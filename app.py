"""
Concentrador de URLs - Backend FastAPI + SQLite
Gerenciador completo de links, favoritos, categorias, tags e métricas de cliques.
"""

import os
import sqlite3
import re
import json
import secrets
import hashlib
import urllib.request
import urllib.parse
from html.parser import HTMLParser
from datetime import datetime, timedelta
from typing import Optional, List

from fastapi import FastAPI, HTTPException, Query, UploadFile, File, Form, Response, Depends, Header, Cookie
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, HttpUrl, Field

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "links_database.db")
STATIC_DIR = os.path.join(BASE_DIR, "static")
BASS_LESSONS_DIR = os.path.join(BASE_DIR, "aulas_contrabaixo")

app = FastAPI(
    title="Concentrador de URLs",
    description="API & Gerenciador moderno de URLs e Favoritos",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def add_no_cache_headers(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

# -------------------------------------------------------------
# Database Setup & Helpers
# -------------------------------------------------------------
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db():
    with get_db() as conn:
        cursor = conn.cursor()
        
        # Categorias
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                icon TEXT DEFAULT 'folder',
                color TEXT DEFAULT '#3b82f6',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)
        
        # Links
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                url TEXT NOT NULL,
                description TEXT DEFAULT '',
                category_id INTEGER,
                tags TEXT DEFAULT '',
                is_favorite INTEGER DEFAULT 0,
                click_count INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
            );
        """)

        # Índices para performance de busca
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_links_category ON links(category_id);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_links_favorite ON links(is_favorite);")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_links_clicks ON links(click_count);")

        # Tabela de Usuários
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                name TEXT DEFAULT 'Administrador',
                is_admin INTEGER DEFAULT 0,
                can_view_home INTEGER DEFAULT 1,
                can_view_work INTEGER DEFAULT 1,
                can_view_music INTEGER DEFAULT 1,
                can_view_personal INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        """)

        # Migração segura para adicionar novas colunas caso a tabela já existisse
        cursor.execute("PRAGMA table_info(users);")
        existing_cols = [c[1] for c in cursor.fetchall()]
        if "is_admin" not in existing_cols:
            cursor.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0;")
        if "can_view_home" not in existing_cols:
            cursor.execute("ALTER TABLE users ADD COLUMN can_view_home INTEGER DEFAULT 1;")
        if "can_view_work" not in existing_cols:
            cursor.execute("ALTER TABLE users ADD COLUMN can_view_work INTEGER DEFAULT 1;")
        if "can_view_music" not in existing_cols:
            cursor.execute("ALTER TABLE users ADD COLUMN can_view_music INTEGER DEFAULT 1;")
        if "can_view_personal" not in existing_cols:
            cursor.execute("ALTER TABLE users ADD COLUMN can_view_personal INTEGER DEFAULT 1;")

        # Tabela de Sessões (Tokens de Acesso)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                expires_at TIMESTAMP NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );
        """)

        # Criar usuário padrão (admin / admin) se não houver usuários cadastrados
        cursor.execute("SELECT COUNT(*) FROM users;")
        if cursor.fetchone()[0] == 0:
            salt = secrets.token_hex(16)
            pwd_hash = hashlib.pbkdf2_hmac("sha256", b"admin", salt.encode("utf-8"), 100000).hex()
            cursor.execute("""
                INSERT INTO users (username, password_hash, salt, name, is_admin, can_view_home, can_view_work, can_view_music, can_view_personal)
                VALUES ('admin', ?, ?, 'Administrador', 1, 1, 1, 1, 1);
            """, (pwd_hash, salt))
        else:
            # Garantir que o admin principal sempre seja admin e tenha acesso total
            cursor.execute("""
                UPDATE users SET 
                    is_admin = 1, 
                    can_view_home = 1, 
                    can_view_work = 1, 
                    can_view_music = 1,
                    can_view_personal = 1 
                WHERE LOWER(username) = 'admin';
            """)

        # Dados iniciais se estiver vazio
        cursor.execute("SELECT COUNT(*) FROM categories;")
        if cursor.fetchone()[0] == 0:
            seed_initial_data(cursor)
            
        conn.commit()

# -------------------------------------------------------------
# Auth Helpers
# -------------------------------------------------------------
def hash_password(password: str, salt: str = None) -> tuple:
    if not salt:
        salt = secrets.token_hex(16)
    pwd_hash = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100000).hex()
    return pwd_hash, salt

def verify_password(password: str, password_hash: str, salt: str) -> bool:
    pwd_hash, _ = hash_password(password, salt)
    return secrets.compare_digest(pwd_hash, password_hash)

def format_user_payload(u: dict) -> dict:
    return {
        "id": u["id"],
        "username": u["username"],
        "name": u.get("name") or u["username"],
        "is_admin": bool(u.get("is_admin", 0)),
        "permissions": {
            "home": bool(u.get("can_view_home", 1)),
            "work": bool(u.get("can_view_work", 1)),
            "music": bool(u.get("can_view_music", 1)),
            "personal": bool(u.get("can_view_personal", 1))
        },
        "created_at": u.get("created_at")
    }

def get_current_user(
    authorization: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None)
):
    token = None
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
    elif session_token:
        token = session_token.strip()

    if not token:
        raise HTTPException(status_code=401, detail="Não autenticado. Faça login para continuar.")

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT u.id, u.username, u.name, u.is_admin, u.can_view_home, u.can_view_work, u.can_view_music, u.can_view_personal, u.created_at, s.expires_at
            FROM sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = ? AND datetime(s.expires_at) > datetime('now');
        """, (token,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=401, detail="Sessão expirada ou inválida. Faça login novamente.")
        return dict(row)

def require_admin(current_user: dict = Depends(get_current_user)):
    if not current_user.get("is_admin"):
        raise HTTPException(status_code=403, detail="Acesso restrito a administradores do sistema.")
    return current_user

def require_work_access(current_user: dict = Depends(get_current_user)):
    if not current_user.get("is_admin") and not current_user.get("can_view_work"):
        raise HTTPException(status_code=403, detail="Você não tem permissão para acessar o módulo de Trabalho.")
    return current_user

def require_personal_access(current_user: dict = Depends(get_current_user)):
    if not current_user.get("is_admin") and not current_user.get("can_view_personal", 1):
        raise HTTPException(status_code=403, detail="Você não tem permissão para acessar o ambiente Pessoal.")
    return current_user

def seed_initial_data(cursor):
    categories = [
        ("Geral", "globe", "#64748b"),
        ("Desenvolvimento", "code", "#3b82f6"),
        ("Segurança & Redes", "shield-check", "#ef4444"),
        ("IA & Produtividade", "sparkles", "#8b5cf6"),
        ("Documentação", "book-open", "#10b981")
    ]
    for name, icon, color in categories:
        cursor.execute("INSERT INTO categories (name, icon, color) VALUES (?, ?, ?);", (name, icon, color))
    
    cursor.execute("SELECT id, name FROM categories;")
    cat_map = {row["name"]: row["id"] for row in cursor.fetchall()}
    
    initial_links = [
        (
            "GitHub",
            "https://github.com",
            "Plataforma de hospedagem de código e controle de versão Git.",
            cat_map.get("Desenvolvimento"),
            "git,dev,codigo,open-source",
            1,
            12
        ),
        (
            "FastAPI Documentation",
            "https://fastapi.tiangolo.com",
            "Documentação oficial do framework FastAPI para Python.",
            cat_map.get("Documentação"),
            "python,api,backend,fastapi",
            1,
            8
        ),
        (
            "Python Official",
            "https://www.python.org",
            "Portal oficial da linguagem Python e downloads.",
            cat_map.get("Desenvolvimento"),
            "python,dev,programming",
            0,
            5
        ),
        (
            "Hugging Face",
            "https://huggingface.co",
            "Comunidade e modelos abertos de inteligência artificial.",
            cat_map.get("IA & Produtividade"),
            "ia,ml,deeplearning,modelos",
            1,
            9
        ),
        (
            "OWASP Top 10",
            "https://owasp.org/www-project-top-ten/",
            "Guia de conscientização sobre as principais vulnerabilidades de segurança web.",
            cat_map.get("Segurança & Redes"),
            "seguranca,appsec,vulnerabilidades",
            0,
            3
        ),
        (
            "DevDocs",
            "https://devdocs.io",
            "Documentações combinadas de centenas de linguagens e ferramentas para desenvolvedores.",
            cat_map.get("Documentação"),
            "docs,dev,referencia",
            1,
            15
        )
    ]
    
    for title, url, desc, cat_id, tags, fav, clicks in initial_links:
        cursor.execute("""
            INSERT INTO links (title, url, description, category_id, tags, is_favorite, click_count)
            VALUES (?, ?, ?, ?, ?, ?, ?);
        """, (title, url, desc, cat_id, tags, fav, clicks))

# -------------------------------------------------------------
# HTML Parser for Metadata Scraping
# -------------------------------------------------------------
class MetadataParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""
        self.description = ""
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        attrs_dict = {k.lower(): v for k, v in attrs if v is not None}
        if tag.lower() == "title" and not self.title:
            self.in_title = True
        elif tag.lower() == "meta":
            name = attrs_dict.get("name", "").lower()
            prop = attrs_dict.get("property", "").lower()
            content = attrs_dict.get("content", "")
            if (name == "description" or prop == "og:description") and not self.description:
                self.description = content
            elif prop == "og:title" and not self.title:
                self.title = content

    def handle_endtag(self, tag):
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data

def fetch_url_metadata(url: str):
    clean_url = url.strip()
    if not clean_url.startswith(("http://", "https://")):
        clean_url = "https://" + clean_url

    parsed = urllib.parse.urlparse(clean_url)
    domain = parsed.netloc or parsed.path.split('/')[0]
    
    metadata = {
        "title": domain,
        "description": "",
        "url": clean_url,
        "domain": domain,
        "favicon": f"https://www.google.com/s2/favicons?domain={domain}&sz=64"
    }

    try:
        req = urllib.request.Request(
            clean_url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
        )
        with urllib.request.urlopen(req, timeout=3.5) as response:
            content_type = response.headers.get("Content-Type", "")
            if "text/html" in content_type:
                raw_html = response.read(65536).decode("utf-8", errors="replace")
                parser = MetadataParser()
                parser.feed(raw_html)
                if parser.title.strip():
                    metadata["title"] = parser.title.strip()
                if parser.description.strip():
                    metadata["description"] = parser.description.strip()
    except Exception:
        # Fallback para domínio limpo
        pass

    return metadata

# -------------------------------------------------------------
# Pydantic Schemas
# -------------------------------------------------------------
class LoginRequest(BaseModel):
    username: str
    password: str

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(..., min_length=4)

class CreateUserRequest(BaseModel):
    username: str = Field(..., min_length=3)
    password: str = Field(..., min_length=4)
    name: str = Field(..., min_length=1)
    is_admin: Optional[bool] = False
    can_view_home: Optional[bool] = True
    can_view_work: Optional[bool] = True
    can_view_music: Optional[bool] = True
    can_view_personal: Optional[bool] = True

class UpdateUserPermissionsRequest(BaseModel):
    name: Optional[str] = None
    is_admin: Optional[bool] = None
    can_view_home: Optional[bool] = None
    can_view_work: Optional[bool] = None
    can_view_music: Optional[bool] = None
    can_view_personal: Optional[bool] = None
    password: Optional[str] = None
class LinkCreate(BaseModel):
    title: str = Field(..., min_length=1)
    url: str = Field(..., min_length=3)
    description: Optional[str] = ""
    category_id: Optional[int] = None
    tags: Optional[str] = ""
    is_favorite: Optional[bool] = False

class LinkUpdate(BaseModel):
    title: Optional[str] = None
    url: Optional[str] = None
    description: Optional[str] = None
    category_id: Optional[int] = None
    tags: Optional[str] = None
    is_favorite: Optional[bool] = None

class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=1)
    icon: Optional[str] = "folder"
    color: Optional[str] = "#3b82f6"

class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None

class MetadataRequest(BaseModel):
    url: str

# -------------------------------------------------------------
# API Endpoints
# -------------------------------------------------------------

@app.on_event("startup")
def on_startup():
    init_db()

# -------------------------------------------------------------
# Auth Endpoints
# -------------------------------------------------------------
@app.post("/api/auth/login")
def login(creds: LoginRequest, response: Response):
    u = creds.username.strip().lower()
    target_user = "admin" if u in ("admin", "admim") else u
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE LOWER(username) = ?;", (target_user,))
        user = cursor.fetchone()
        if not user or not verify_password(creds.password, user["password_hash"], user["salt"]):
            raise HTTPException(status_code=401, detail="Usuário ou senha inválidos.")

        token = secrets.token_urlsafe(32)
        expires_at = (datetime.now() + timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
        cursor.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?);", (token, user["id"], expires_at))
        conn.commit()

        response.set_cookie(
            key="session_token",
            value=token,
            max_age=30 * 86400,
            httponly=True,
            samesite="lax"
        )
        return {
            "success": True,
            "token": token,
            "access_token": token,
            "token_type": "bearer",
            "user": format_user_payload(dict(user))
        }

@app.post("/api/auth/logout")
def logout(response: Response, current_user: dict = Depends(get_current_user)):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM sessions WHERE user_id = ?;", (current_user["id"],))
        conn.commit()
    response.delete_cookie(key="session_token")
    return {"success": True, "message": "Logout realizado com sucesso."}

@app.get("/api/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return format_user_payload(current_user)

# -------------------------------------------------------------
# Administration Endpoints (Gestão de Usuários e Permissões)
# -------------------------------------------------------------
@app.get("/api/admin/users")
def admin_list_users(current_user: dict = Depends(require_admin)):
    """Lista todos os usuários e suas respectivas permissões de visualização."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, username, name, is_admin, can_view_home, can_view_work, can_view_music, can_view_personal, created_at
            FROM users
            ORDER BY id ASC;
        """)
        users = []
        for row in cursor.fetchall():
            users.append(format_user_payload(dict(row)))
        return users

@app.post("/api/admin/users")
def admin_create_user(body: CreateUserRequest, current_user: dict = Depends(require_admin)):
    """Cria um novo usuário e define o que ele poderá visualizar."""
    clean_user = body.username.strip().lower()
    if not re.match(r"^[a-zA-Z0-9_\-\.]{3,30}$", clean_user):
        raise HTTPException(status_code=400, detail="Nome de usuário deve ter entre 3 e 30 caracteres alfanuméricos.")

    clean_name = body.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Nome completo deve ter pelo menos 2 caracteres.")

    if len(body.password) < 4:
        raise HTTPException(status_code=400, detail="A senha deve ter pelo menos 4 caracteres.")

    pwd_hash, salt = hash_password(body.password)
    with get_db() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute("""
                INSERT INTO users (username, password_hash, salt, name, is_admin, can_view_home, can_view_work, can_view_music, can_view_personal)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """, (
                clean_user,
                pwd_hash,
                salt,
                clean_name,
                1 if body.is_admin else 0,
                1 if body.can_view_home else 0,
                1 if body.can_view_work else 0,
                1 if body.can_view_music else 0,
                1 if body.can_view_personal else 0
            ))
            conn.commit()
            new_id = cursor.lastrowid
            cursor.execute("SELECT * FROM users WHERE id = ?;", (new_id,))
            new_user = dict(cursor.fetchone())
            return {"success": True, "user": format_user_payload(new_user)}
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=400, detail="Já existe um usuário cadastrado com este login.")

@app.put("/api/admin/users/{user_id}")
def admin_update_user(user_id: int, body: UpdateUserPermissionsRequest, current_user: dict = Depends(require_admin)):
    """Atualiza as permissões de visualização e dados de um usuário."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE id = ?;", (user_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Usuário não encontrado.")
        existing = dict(existing)

        is_admin_val = existing["is_admin"]
        if body.is_admin is not None:
            if existing["username"].lower() == "admin" and not body.is_admin:
                raise HTTPException(status_code=400, detail="O usuário padrão 'admin' principal não pode perder privilégios de administrador.")
            is_admin_val = 1 if body.is_admin else 0

        name_val = body.name.strip() if body.name is not None and body.name.strip() else existing["name"]
        can_home = 1 if (body.can_view_home if body.can_view_home is not None else existing["can_view_home"]) else 0
        can_work = 1 if (body.can_view_work if body.can_view_work is not None else existing["can_view_work"]) else 0
        can_music = 1 if (body.can_view_music if body.can_view_music is not None else existing["can_view_music"]) else 0
        can_personal = 1 if (body.can_view_personal if body.can_view_personal is not None else existing.get("can_view_personal", 1)) else 0

        if body.password and len(body.password.strip()) >= 4:
            new_hash, new_salt = hash_password(body.password.strip())
            cursor.execute("""
                UPDATE users SET name = ?, is_admin = ?, can_view_home = ?, can_view_work = ?, can_view_music = ?, can_view_personal = ?, password_hash = ?, salt = ?
                WHERE id = ?;
            """, (name_val, is_admin_val, can_home, can_work, can_music, can_personal, new_hash, new_salt, user_id))
        else:
            cursor.execute("""
                UPDATE users SET name = ?, is_admin = ?, can_view_home = ?, can_view_work = ?, can_view_music = ?, can_view_personal = ?
                WHERE id = ?;
            """, (name_val, is_admin_val, can_home, can_work, can_music, can_personal, user_id))

        conn.commit()
        cursor.execute("SELECT * FROM users WHERE id = ?;", (user_id,))
        updated = dict(cursor.fetchone())
        return {"success": True, "user": format_user_payload(updated)}

@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: int, current_user: dict = Depends(require_admin)):
    """Exclui um usuário do sistema."""
    if user_id == current_user["id"]:
        raise HTTPException(status_code=400, detail="Você não pode excluir sua própria conta enquanto estiver conectado.")

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE id = ?;", (user_id,))
        user = cursor.fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="Usuário não encontrado.")
        if user["username"].lower() == "admin":
            raise HTTPException(status_code=400, detail="O usuário padrão 'admin' não pode ser excluído.")

        cursor.execute("DELETE FROM sessions WHERE user_id = ?;", (user_id,))
        cursor.execute("DELETE FROM users WHERE id = ?;", (user_id,))
        conn.commit()
        return {"success": True, "message": f"Usuário {user['username']} excluído com sucesso."}

@app.post("/api/auth/change-password")
def change_password(payload: ChangePasswordRequest, current_user: dict = Depends(get_current_user)):
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM users WHERE id = ?;", (current_user["id"],))
        user = cursor.fetchone()
        if not user or not verify_password(payload.current_password, user["password_hash"], user["salt"]):
            raise HTTPException(status_code=400, detail="Senha atual incorreta.")

        clean_new = payload.new_password.strip()
        if len(clean_new) < 4:
            raise HTTPException(status_code=400, detail="A nova senha deve ter no mínimo 4 caracteres.")

        new_hash, new_salt = hash_password(clean_new)
        cursor.execute("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?;", (new_hash, new_salt, user["id"]))
        conn.commit()
        return {"success": True, "message": "Senha alterada com sucesso!"}

@app.get("/api/metadata")
def get_metadata(url: str, current_user: dict = Depends(require_work_access)):
    """Obtém automaticamente título, descrição e favicon da URL fornecida."""
    if not url:
        raise HTTPException(status_code=400, detail="URL é obrigatória.")
    return fetch_url_metadata(url)

@app.post("/api/metadata")
def post_metadata(payload: MetadataRequest, current_user: dict = Depends(require_work_access)):
    """Obtém automaticamente título, descrição e favicon via POST."""
    return fetch_url_metadata(payload.url)

@app.get("/api/stats")
def get_stats(current_user: dict = Depends(require_work_access)):
    """Retorna estatísticas gerais do concentrador."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM links;")
        total_links = cursor.fetchone()[0]

        cursor.execute("SELECT COALESCE(SUM(click_count), 0) FROM links;")
        total_clicks = cursor.fetchone()[0]

        cursor.execute("SELECT COUNT(*) FROM categories;")
        total_categories = cursor.fetchone()[0]

        cursor.execute("SELECT COUNT(*) FROM links WHERE is_favorite = 1;")
        total_favorites = cursor.fetchone()[0]

        cursor.execute("""
            SELECT l.id, l.title, l.url, l.click_count, c.name as category_name, c.color as category_color
            FROM links l
            LEFT JOIN categories c ON l.category_id = c.id
            ORDER BY l.click_count DESC, l.id DESC
            LIMIT 5;
        """)
        top_links = [dict(row) for row in cursor.fetchall()]

        return {
            "total_links": total_links,
            "total_clicks": total_clicks,
            "total_categories": total_categories,
            "total_favorites": total_favorites,
            "top_links": top_links
        }

@app.get("/api/categories")
def list_categories(current_user: dict = Depends(require_work_access)):
    """Lista todas as categorias e a quantidade de links em cada uma."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT c.*, COUNT(l.id) AS link_count
            FROM categories c
            LEFT JOIN links l ON l.category_id = c.id
            GROUP BY c.id
            ORDER BY c.name ASC;
        """)
        return [dict(row) for row in cursor.fetchall()]

@app.post("/api/categories")
def create_category(cat: CategoryCreate, current_user: dict = Depends(require_work_access)):
    """Cria uma nova categoria."""
    name = cat.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Nome da categoria não pode ser vazio.")
    
    with get_db() as conn:
        cursor = conn.cursor()
        try:
            cursor.execute("""
                INSERT INTO categories (name, icon, color)
                VALUES (?, ?, ?);
            """, (name, cat.icon or "folder", cat.color or "#3b82f6"))
            conn.commit()
            cat_id = cursor.lastrowid
            return {"id": cat_id, "name": name, "icon": cat.icon, "color": cat.color, "link_count": 0}
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=400, detail="Já existe uma categoria com este nome.")

@app.put("/api/categories/{cat_id}")
def update_category(cat_id: int, cat: CategoryUpdate, current_user: dict = Depends(require_work_access)):
    """Atualiza dados de uma categoria."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM categories WHERE id = ?;", (cat_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Categoria não encontrada.")
        
        name = cat.name.strip() if cat.name is not None else existing["name"]
        icon = cat.icon if cat.icon is not None else existing["icon"]
        color = cat.color if cat.color is not None else existing["color"]

        try:
            cursor.execute("""
                UPDATE categories
                SET name = ?, icon = ?, color = ?
                WHERE id = ?;
            """, (name, icon, color, cat_id))
            conn.commit()
            return {"id": cat_id, "name": name, "icon": icon, "color": color}
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=400, detail="Já existe outra categoria com este nome.")

@app.delete("/api/categories/{cat_id}")
def delete_category(cat_id: int, current_user: dict = Depends(require_work_access)):
    """Exclui uma categoria. Os links vinculados têm a categoria redefinida para nula."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM categories WHERE id = ?;", (cat_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Categoria não encontrada.")
        conn.commit()
        return {"success": True, "message": "Categoria removida com sucesso."}

@app.get("/api/tags")
def list_tags(current_user: dict = Depends(require_work_access)):
    """Retorna todas as tags únicas e o número de ocorrências."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT tags FROM links WHERE tags IS NOT NULL AND tags != '';")
        tag_counts = {}
        for row in cursor.fetchall():
            raw_tags = row["tags"].split(",")
            for t in raw_tags:
                tag = t.strip().lower()
                if tag:
                    tag_counts[tag] = tag_counts.get(tag, 0) + 1
        
        sorted_tags = sorted([{"name": k, "count": v} for k, v in tag_counts.items()], key=lambda x: (-x["count"], x["name"]))
        return sorted_tags

@app.get("/api/links")
def list_links(
    q: Optional[str] = None,
    category_id: Optional[int] = None,
    tag: Optional[str] = None,
    favorite_only: bool = False,
    sort_by: str = Query("recent", pattern="^(recent|clicks|title|az)$"),
    current_user: dict = Depends(require_work_access)
):
    """Lista links com suporte a pesquisa, filtros de categoria, tag, favorito e ordenação."""
    query_parts = ["""
        SELECT l.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
        FROM links l
        LEFT JOIN categories c ON l.category_id = c.id
        WHERE 1=1
    """]
    params = []

    if q and q.strip():
        search_term = f"%{q.strip()}%"
        query_parts.append("AND (l.title LIKE ? OR l.url LIKE ? OR l.description LIKE ? OR l.tags LIKE ?)")
        params.extend([search_term, search_term, search_term, search_term])

    if category_id is not None:
        query_parts.append("AND l.category_id = ?")
        params.append(category_id)

    if tag and tag.strip():
        tag_term = f"%{tag.strip().lower()}%"
        query_parts.append("AND LOWER(l.tags) LIKE ?")
        params.append(tag_term)

    if favorite_only:
        query_parts.append("AND l.is_favorite = 1")

    # Ordenação
    if sort_by == "clicks":
        query_parts.append("ORDER BY l.click_count DESC, l.updated_at DESC")
    elif sort_by in ("title", "az"):
        query_parts.append("ORDER BY LOWER(l.title) ASC")
    else: # recent
        query_parts.append("ORDER BY l.id DESC")

    final_sql = " ".join(query_parts)

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(final_sql, params)
        rows = cursor.fetchall()
        
        result = []
        for r in rows:
            item = dict(r)
            tag_list = [t.strip() for t in (item.get("tags") or "").split(",") if t.strip()]
            item["tag_list"] = tag_list
            item["is_favorite"] = bool(item["is_favorite"])
            # Extrair domínio para exibição e favicon
            try:
                parsed = urllib.parse.urlparse(item["url"])
                domain = parsed.netloc or parsed.path
            except Exception:
                domain = item["url"]
            item["domain"] = domain
            item["favicon"] = f"https://www.google.com/s2/favicons?domain={domain}&sz=64"
            result.append(item)
            
        return result

@app.post("/api/links")
def create_link(link: LinkCreate, current_user: dict = Depends(require_work_access)):
    """Cria um novo link no concentrador."""
    url = link.url.strip()
    if not url.startswith(("http://", "https://")):
        url = "https://" + url

    title = link.title.strip()
    if not title:
        metadata = fetch_url_metadata(url)
        title = metadata["title"]

    tags_clean = ",".join([t.strip().lower() for t in link.tags.split(",") if t.strip()]) if link.tags else ""

    with get_db() as conn:
        cursor = conn.cursor()

        # Evitar criação duplicada acidental (duplo clique / requisições simultâneas em menos de 4s)
        cursor.execute("""
            SELECT id FROM links
            WHERE url = ? AND (category_id = ? OR (category_id IS NULL AND ? IS NULL))
            AND datetime(created_at) >= datetime('now', '-4 seconds');
        """, (url, link.category_id, link.category_id))
        duplicate = cursor.fetchone()
        if duplicate:
            dup_id = duplicate["id"]
            cursor.execute("""
                SELECT l.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
                FROM links l
                LEFT JOIN categories c ON l.category_id = c.id
                WHERE l.id = ?;
            """, (dup_id,))
            existing_created = dict(cursor.fetchone())
            existing_created["tag_list"] = [t.strip() for t in (existing_created.get("tags") or "").split(",") if t.strip()]
            existing_created["is_favorite"] = bool(existing_created["is_favorite"])
            return existing_created

        cursor.execute("""
            INSERT INTO links (title, url, description, category_id, tags, is_favorite, click_count)
            VALUES (?, ?, ?, ?, ?, ?, 0);
        """, (title, url, link.description or "", link.category_id, tags_clean, 1 if link.is_favorite else 0))
        conn.commit()
        link_id = cursor.lastrowid

        cursor.execute("""
            SELECT l.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
            FROM links l
            LEFT JOIN categories c ON l.category_id = c.id
            WHERE l.id = ?;
        """, (link_id,))
        created = dict(cursor.fetchone())
        created["tag_list"] = [t.strip() for t in created["tags"].split(",") if t.strip()]
        created["is_favorite"] = bool(created["is_favorite"])
        return created

@app.put("/api/links/{link_id}")
@app.post("/api/links/{link_id}")
def update_link(link_id: int, link: LinkUpdate, current_user: dict = Depends(require_work_access)):
    """Atualiza um link existente."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM links WHERE id = ?;", (link_id,))
        existing = cursor.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Link não encontrado.")

        title = link.title.strip() if link.title is not None else existing["title"]
        url = link.url.strip() if link.url is not None else existing["url"]
        if url and not url.startswith(("http://", "https://")):
            url = "https://" + url

        description = link.description if link.description is not None else existing["description"]
        category_id = link.category_id
        
        if link.tags is not None:
            tags = ",".join([t.strip().lower() for t in link.tags.split(",") if t.strip()])
        else:
            tags = existing["tags"] or ""

        is_fav = (1 if link.is_favorite else 0) if link.is_favorite is not None else existing["is_favorite"]

        cursor.execute("""
            UPDATE links
            SET title = ?, url = ?, description = ?, category_id = ?, tags = ?, is_favorite = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
        """, (title, url, description, category_id, tags, is_fav, link_id))
        conn.commit()

        cursor.execute("""
            SELECT l.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
            FROM links l
            LEFT JOIN categories c ON l.category_id = c.id
            WHERE l.id = ?;
        """, (link_id,))
        updated = dict(cursor.fetchone())
        updated["tag_list"] = [t.strip() for t in (updated.get("tags") or "").split(",") if t.strip()]
        updated["is_favorite"] = bool(updated["is_favorite"])
        try:
            parsed = urllib.parse.urlparse(updated["url"])
            domain = parsed.netloc or parsed.path
        except Exception:
            domain = updated["url"]
        updated["domain"] = domain
        updated["favicon"] = f"https://www.google.com/s2/favicons?domain={domain}&sz=64"
        return updated

@app.delete("/api/links/{link_id}")
def delete_link(link_id: int, current_user: dict = Depends(require_work_access)):
    """Exclui um link do concentrador."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM links WHERE id = ?;", (link_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Link não encontrado.")
        conn.commit()
        return {"success": True, "message": "Link removido com sucesso."}

@app.post("/api/links/{link_id}/click")
def track_click(link_id: int):
    """Incrementa a contagem de cliques do link."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE links
            SET click_count = click_count + 1, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
        """, (link_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Link não encontrado.")
        conn.commit()

        cursor.execute("SELECT click_count, url FROM links WHERE id = ?;", (link_id,))
        row = cursor.fetchone()
        return {"click_count": row["click_count"], "url": row["url"]}

@app.post("/api/links/{link_id}/toggle-favorite")
def toggle_favorite(link_id: int, current_user: dict = Depends(require_work_access)):
    """Alterna o status de favorito de um link."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT is_favorite FROM links WHERE id = ?;", (link_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Link não encontrado.")
        
        new_status = 0 if row["is_favorite"] == 1 else 1
        cursor.execute("""
            UPDATE links SET is_favorite = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?;
        """, (new_status, link_id))
        conn.commit()
        return {"is_favorite": bool(new_status)}

@app.get("/go/{link_id}")
def redirect_link(link_id: int):
    """Redirecionador rápido que conta o clique e redireciona para a URL de destino."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE links
            SET click_count = click_count + 1, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?;
        """, (link_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Link não encontrado.")
        conn.commit()
        
        cursor.execute("SELECT url FROM links WHERE id = ?;", (link_id,))
        url = cursor.fetchone()["url"]
        return RedirectResponse(url=url, status_code=302)

# -------------------------------------------------------------
# Export & Import Endpoints
# -------------------------------------------------------------
@app.get("/api/export")
def export_links(format: str = Query("json", pattern="^(json|html)$"), current_user: dict = Depends(require_work_access)):
    """Exporta todos os links e categorias em formato JSON ou Netscape Bookmark HTML (Chrome/Firefox/Edge)."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM categories ORDER BY id ASC;")
        categories = [dict(c) for c in cursor.fetchall()]

        cursor.execute("""
            SELECT l.*, c.name AS category_name
            FROM links l
            LEFT JOIN categories c ON l.category_id = c.id
            ORDER BY l.id ASC;
        """)
        links = [dict(l) for l in cursor.fetchall()]

    if format == "json":
        export_data = {
            "version": "1.0",
            "exported_at": datetime.now().isoformat(),
            "categories": categories,
            "links": links
        }
        content = json.dumps(export_data, indent=2, ensure_ascii=False)
        return HTMLResponse(
            content=content,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="links_backup.json"'}
        )

    elif format == "html":
        # Formato Netscape Bookmark File padrão aceito por todos os navegadores
        lines = [
            "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
            "<!-- This is an automatically generated file. It will be read and overwritten. Do Not Edit! -->",
            '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
            "<TITLE>Bookmarks</TITLE>",
            "<H1>Bookmarks</H1>",
            "<DL><p>"
        ]

        # Agrupar links por categoria
        by_category = {}
        for l in links:
            cat = l.get("category_name") or "Geral"
            by_category.setdefault(cat, []).append(l)

        for cat_name, cat_links in by_category.items():
            lines.append(f"    <DT><H3 ADD_DATE=\"{int(datetime.now().timestamp())}\">{cat_name}</H3>")
            lines.append("    <DL><p>")
            for item in cat_links:
                title = item.get("title") or item["url"]
                url = item["url"]
                tags = item.get("tags") or ""
                lines.append(f'        <DT><A HREF="{url}" TAGS="{tags}">{title}</A>')
                if item.get("description"):
                    lines.append(f'        <DD>{item["description"]}')
            lines.append("    </DL><p>")

        lines.append("</DL><p>")
        html_content = "\n".join(lines)
        return HTMLResponse(
            content=html_content,
            media_type="text/html",
            headers={"Content-Disposition": 'attachment; filename="favoritos_concentrador.html"'}
        )

@app.post("/api/import")
async def import_links(file: UploadFile = File(...), current_user: dict = Depends(require_work_access)):
    """Importa links a partir de um arquivo JSON de backup ou arquivo HTML de favoritos do navegador."""
    contents = await file.read()
    filename = (file.filename or "").lower()
    
    imported_links = 0
    imported_categories = 0

    with get_db() as conn:
        cursor = conn.cursor()

        # Obter categorias existentes
        cursor.execute("SELECT id, LOWER(name) as lname FROM categories;")
        cat_map = {row["lname"]: row["id"] for row in cursor.fetchall()}

        def get_or_create_category(cat_name):
            nonlocal imported_categories
            clean_name = (cat_name or "Geral").strip()
            lname = clean_name.lower()
            if lname in cat_map:
                return cat_map[lname]
            cursor.execute("INSERT INTO categories (name, icon, color) VALUES (?, 'folder', '#3b82f6');", (clean_name,))
            conn.commit()
            new_id = cursor.lastrowid
            cat_map[lname] = new_id
            imported_categories += 1
            return new_id

        if filename.endswith(".json") or file.content_type == "application/json":
            try:
                data = json.loads(contents.decode("utf-8", errors="replace"))
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Arquivo JSON inválido: {str(e)}")

            # Importar categorias do JSON se existirem
            for cat in data.get("categories", []):
                get_or_create_category(cat.get("name", "Geral"))

            # Importar links
            for item in data.get("links", []):
                url = item.get("url")
                if not url:
                    continue
                title = item.get("title") or url
                desc = item.get("description", "")
                tags = item.get("tags", "")
                cat_name = item.get("category_name")
                cat_id = get_or_create_category(cat_name) if cat_name else item.get("category_id")
                fav = 1 if item.get("is_favorite") else 0
                clicks = item.get("click_count", 0)

                cursor.execute("""
                    INSERT INTO links (title, url, description, category_id, tags, is_favorite, click_count)
                    VALUES (?, ?, ?, ?, ?, ?, ?);
                """, (title, url, desc, cat_id, tags, fav, clicks))
                imported_links += 1

            conn.commit()

        elif filename.endswith(".html") or "html" in (file.content_type or ""):
            # Parse Netscape Bookmarks HTML
            html_text = contents.decode("utf-8", errors="replace")
            
            # Extrair blocos <DT><H3> (pastas) e <DT><A HREF="..."> (links)
            # Regex simples para bookmarks Netscape
            link_pattern = re.compile(r'<A\s+HREF="([^"]+)"[^>]*>(.*?)</A>', re.IGNORECASE)
            folder_pattern = re.compile(r'<H3[^>]*>(.*?)</H3>', re.IGNORECASE)

            # Processamento por linhas/blocos
            current_category = "Favoritos Importados"
            for line in html_text.splitlines():
                folder_match = folder_pattern.search(line)
                if folder_match:
                    folder_name = folder_match.group(1).strip()
                    if folder_name and folder_name.lower() not in ["bookmarks", "favoritos"]:
                        current_category = folder_name

                link_match = link_pattern.search(line)
                if link_match:
                    url = link_match.group(1).strip()
                    title = link_match.group(2).strip() or url
                    if url.startswith(("http://", "https://")):
                        cat_id = get_or_create_category(current_category)
                        cursor.execute("""
                            INSERT INTO links (title, url, description, category_id, tags, is_favorite, click_count)
                            VALUES (?, ?, '', ?, 'importado', 0, 0);
                        """, (title, url, cat_id))
                        imported_links += 1

            conn.commit()
        else:
            raise HTTPException(status_code=400, detail="Formato não suportado. Envie um arquivo .json ou .html de favoritos.")

    return {
        "success": True,
        "imported_links": imported_links,
        "imported_categories": imported_categories,
        "message": f"Sucesso! {imported_links} links e {imported_categories} categorias importadas."
    }

# -------------------------------------------------------------
# Personal Module: Aulas de Contrabaixo (.md)
# -------------------------------------------------------------
def _classify_bass_module(number: str) -> str:
    if number == "00":
        return "Índice & Roteiro"
    if number.isdigit():
        n = int(number)
        if n <= 2:
            return "Módulo 1 — Fundamentos"
        if n <= 7:
            return "Módulo 2 — Técnica"
        if n <= 11:
            return "Módulo 3 — Teoria e Harmonia"
        if n <= 19:
            return "Módulo 4 — Groove e Estilos"
        return "Módulo 5 — Expressão e Som"
    return "Material Complementar"

def _parse_bass_lesson_info(filename: str, filepath: str) -> dict:
    num_match = re.match(r"^(\d+)-", filename)
    number = num_match.group(1) if num_match else ""
    title = filename[:-3].replace("-", " ").title()
    level = ""
    suggested_time = ""

    try:
        with open(filepath, "r", encoding="utf-8") as f:
            head_lines = [f.readline() for _ in range(10)]
        for line in head_lines:
            stripped = line.strip()
            if stripped.startswith("# "):
                title = stripped[2:].strip()
            elif "**Nível:**" in stripped:
                lvl_m = re.search(r"\*\*Nível:\*\*\s*([^·\n]+)", stripped)
                if lvl_m:
                    level = lvl_m.group(1).strip()
                time_m = re.search(r"\*\*Tempo sugerido:\*\*\s*([^·\n]+)", stripped)
                if time_m:
                    suggested_time = time_m.group(1).strip()
    except OSError:
        pass

    return {
        "filename": filename,
        "number": number,
        "title": title,
        "module": _classify_bass_module(number),
        "level": level,
        "suggested_time": suggested_time,
        "size": os.path.getsize(filepath) if os.path.exists(filepath) else 0
    }

@app.get("/api/personal/contrabaixo/lessons")
def list_bass_lessons(current_user: dict = Depends(require_personal_access)):
    """Lista todas as aulas de contrabaixo em Markdown disponíveis na pasta aulas_contrabaixo."""
    if not os.path.isdir(BASS_LESSONS_DIR):
        return {"lessons": [], "total": 0}

    files = sorted(f for f in os.listdir(BASS_LESSONS_DIR) if f.lower().endswith(".md"))
    lessons = [
        _parse_bass_lesson_info(fname, os.path.join(BASS_LESSONS_DIR, fname))
        for fname in files
    ]
    return {"lessons": lessons, "total": len(lessons)}

@app.get("/api/personal/contrabaixo/lessons/{filename}")
def get_bass_lesson(filename: str, current_user: dict = Depends(require_personal_access)):
    """Retorna o conteúdo Markdown bruto de uma aula de contrabaixo."""
    safe_name = os.path.basename(filename)
    if safe_name != filename or ".." in filename or not safe_name.lower().endswith(".md"):
        raise HTTPException(status_code=400, detail="Nome de arquivo inválido.")

    filepath = os.path.join(BASS_LESSONS_DIR, safe_name)
    if not os.path.isfile(filepath):
        raise HTTPException(status_code=404, detail="Aula não encontrada.")

    with open(filepath, "r", encoding="utf-8") as f:
        content = f.read()

    info = _parse_bass_lesson_info(safe_name, filepath)
    info["content"] = content
    return info

# -------------------------------------------------------------
# Static files and root route
# -------------------------------------------------------------
if os.path.exists(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

@app.get("/")
def serve_index():
    index_file = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_file):
        return FileResponse(
            index_file,
            headers={
                "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
                "Pragma": "no-cache",
                "Expires": "0"
            }
        )
    return HTMLResponse("<h1>Concentrador de URLs</h1><p>Frontend não encontrado na pasta static.</p>")

if __name__ == "__main__":
    import uvicorn
    print("\n" + "=" * 60)
    print("🚀 Concentrador de URLs iniciado com sucesso!")
    print("👉 Acesse no seu navegador: http://localhost:8000")
    print("👉 Documentação da API:    http://localhost:8000/docs")
    print("=" * 60 + "\n")
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)
