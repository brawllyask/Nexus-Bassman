/**
 * Concentrador de URLs & Portal de Aplicações
 * Vanilla JS Moderno com Autenticação e Arquitetura Modular
 */

// Estado Global da Aplicação
const state = {
  authToken: localStorage.getItem('auth_token') || '',
  currentUser: null,
  currentView: 'login', // 'login' | 'home' | 'urlhub'
  currentPortalTab: 'work', // 'work' | 'home' | 'music'
  adminUsersList: [],
  links: [],
  categories: [],
  tags: [],
  stats: { total_links: 0, total_clicks: 0, total_categories: 0, total_favorites: 0 },
  currentFilter: { type: 'all', value: null, label: 'Todos os Links' },
  searchQuery: '',
  sortBy: 'recent',
  viewMode: localStorage.getItem('urlhub_view') || 'grid',
  theme: localStorage.getItem('urlhub_theme') || 'dark',
  bassLessons: [],
  bassActiveFilename: localStorage.getItem('contrabaixo_last_lesson') || '00-INDICE.md',
  bassActiveContent: '',
  bassSearchQuery: '',
  bassCompleted: JSON.parse(localStorage.getItem('contrabaixo_completed') || '[]')
};

// Inicialização
document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  setupEventListeners();
  const authenticated = await checkAuth();
  if (!authenticated) {
    switchView('login');
  }
});

// -------------------------------------------------------------
// Autenticação & Cliente de API (apiFetch)
// -------------------------------------------------------------
async function apiFetch(url, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  if (state.authToken) {
    headers['Authorization'] = `Bearer ${state.authToken}`;
  }
  const fetchOptions = {
    ...options,
    headers,
    credentials: 'same-origin',
    cache: 'no-store'
  };

  const res = await fetch(url, fetchOptions);

  if (res.status === 401 && !url.includes('/api/auth/login')) {
    state.authToken = '';
    state.currentUser = null;
    localStorage.removeItem('auth_token');
    switchView('login');
  }

  return res;
}

async function checkAuth() {
  try {
    const res = await apiFetch('/api/auth/me');
    if (res.ok) {
      const user = await res.json();
      state.currentUser = user;
      updateUserDisplay();
      applyUserPermissions(user);
      await loadAllData();
      switchView('home');
      return true;
    }
  } catch (err) {
    console.error('Falha ao verificar autenticação:', err);
  }
  state.authToken = '';
  state.currentUser = null;
  localStorage.removeItem('auth_token');
  return false;
}

async function handleLoginSubmit(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const usernameInput = document.getElementById('loginUsername');
  const passwordInput = document.getElementById('loginPassword');
  const errorEl = document.getElementById('loginErrorMessage');
  const btnSubmit = document.getElementById('btnLoginSubmit');

  const username = usernameInput ? usernameInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';

  if (!username || !password) {
    if (errorEl) {
      errorEl.textContent = 'Informe usuário e senha para continuar.';
      errorEl.style.display = 'block';
    }
    return;
  }

  if (errorEl) errorEl.style.display = 'none';
  const originalHtml = btnSubmit.innerHTML;
  btnSubmit.disabled = true;
  btnSubmit.innerHTML = `<span>Autenticando...</span>`;

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ username, password })
    });

    if (res.ok) {
      const data = await res.json();
      const token = data.access_token || data.token;
      state.authToken = token;
      localStorage.setItem('auth_token', token);
      state.currentUser = data.user;
      updateUserDisplay();
      applyUserPermissions(data.user);
      if (passwordInput) passwordInput.value = '';

      await loadAllData();
      switchView('home');
      showToast(`Bem-vindo, ${data.user.name || data.user.username}! 👋`);
    } else {
      let detail = 'Usuário ou senha incorretos.';
      try {
        const err = await res.json();
        if (err.detail) detail = err.detail;
      } catch (_) {}
      if (errorEl) {
        errorEl.textContent = detail;
        errorEl.style.display = 'block';
      }
      if (passwordInput) passwordInput.focus();
    }
  } catch (err) {
    console.error('Erro no login:', err);
    if (errorEl) {
      errorEl.textContent = 'Erro ao conectar ao servidor. Verifique se o backend está ativo.';
      errorEl.style.display = 'block';
    }
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.innerHTML = originalHtml;
    refreshIcons();
  }
}

async function handleLogout() {
  closeAllDropdowns();
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  } catch (err) {
    console.error('Erro ao efetuar logout:', err);
  } finally {
    state.authToken = '';
    state.currentUser = null;
    localStorage.removeItem('auth_token');
    switchView('login');
    showToast('Você saiu do sistema com segurança.');
  }
}

function openChangePasswordModal() {
  closeAllDropdowns();
  const errorEl = document.getElementById('changePasswordError');
  if (errorEl) errorEl.style.display = 'none';
  const c = document.getElementById('currentPassword');
  const n = document.getElementById('newPassword');
  const cf = document.getElementById('confirmNewPassword');
  if (c) c.value = '';
  if (n) n.value = '';
  if (cf) cf.value = '';
  openModal('modalChangePassword');
  setTimeout(() => { if (c) c.focus(); }, 150);
}

async function handleChangePasswordSubmit(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const currentInput = document.getElementById('currentPassword');
  const newInput = document.getElementById('newPassword');
  const confirmInput = document.getElementById('confirmNewPassword');
  const errorEl = document.getElementById('changePasswordError');
  const btnSubmit = document.getElementById('btnChangePasswordSubmit');

  const currentPassword = currentInput ? currentInput.value : '';
  const newPassword = newInput ? newInput.value : '';
  const confirmNewPassword = confirmInput ? confirmInput.value : '';

  if (errorEl) errorEl.style.display = 'none';

  if (!currentPassword || !newPassword) {
    if (errorEl) {
      errorEl.textContent = 'Preencha todos os campos obrigatórios.';
      errorEl.style.display = 'block';
    }
    return;
  }

  if (newPassword.length < 4) {
    if (errorEl) {
      errorEl.textContent = 'A nova senha deve ter no mínimo 4 caracteres.';
      errorEl.style.display = 'block';
    }
    if (newInput) newInput.focus();
    return;
  }

  if (newPassword !== confirmNewPassword) {
    if (errorEl) {
      errorEl.textContent = 'A confirmação de senha não confere com a nova senha.';
      errorEl.style.display = 'block';
    }
    if (confirmInput) confirmInput.focus();
    return;
  }

  const originalText = btnSubmit.textContent;
  btnSubmit.disabled = true;
  btnSubmit.textContent = 'Salvando...';

  try {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword
      })
    });

    if (res.ok) {
      closeModal('modalChangePassword');
      if (currentInput) currentInput.value = '';
      if (newInput) newInput.value = '';
      if (confirmInput) confirmInput.value = '';
      showToast('Senha alterada com sucesso! 🔐');
    } else {
      let detail = 'Erro ao alterar a senha.';
      try {
        const err = await res.json();
        if (err.detail) detail = err.detail;
      } catch (_) {}
      if (errorEl) {
        errorEl.textContent = detail;
        errorEl.style.display = 'block';
      }
    }
  } catch (err) {
    console.error('Erro na alteração de senha:', err);
    if (errorEl) {
      errorEl.textContent = 'Erro ao comunicar com o servidor.';
      errorEl.style.display = 'block';
    }
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = originalText;
  }
}

function updateUserDisplay() {
  const name = state.currentUser ? (state.currentUser.name || state.currentUser.username) : 'Administrador';
  document.querySelectorAll('.userNameDisplay').forEach(el => {
    el.textContent = name;
  });
}

// -------------------------------------------------------------
// Permissões de Usuário e Visibilidade dos Ambientes
// -------------------------------------------------------------
function applyUserPermissions(user) {
  if (!user) return;

  const perms = user.permissions || { home: true, work: true, music: true, personal: true };
  const isAdmin = Boolean(user.is_admin);

  // Visibilidade dos botões de redirecionamento na tela inicial
  const btnHome = document.getElementById('btnLaunchHome');
  const btnWork = document.getElementById('btnLaunchWork');
  const btnMusic = document.getElementById('btnLaunchMusic');
  const btnPersonal = document.getElementById('btnLaunchPersonal');

  if (btnHome) btnHome.style.display = (isAdmin || perms.home) ? 'flex' : 'none';
  if (btnWork) btnWork.style.display = (isAdmin || perms.work) ? 'flex' : 'none';
  if (btnMusic) btnMusic.style.display = (isAdmin || perms.music) ? 'flex' : 'none';
  if (btnPersonal) btnPersonal.style.display = (isAdmin || perms.personal !== false) ? 'flex' : 'none';

  // Visibilidade da barra e menu de administração (apenas admins)
  const adminSection = document.getElementById('portalAdminSection');
  if (adminSection) adminSection.style.display = isAdmin ? 'flex' : 'none';

  document.querySelectorAll('.admin-only-item').forEach(el => {
    el.style.display = isAdmin ? 'flex' : 'none';
  });
}

// -------------------------------------------------------------
// Administração: Gestão de Usuários e Permissões
// -------------------------------------------------------------
let adminUsersList = [];

async function openAdminModal() {
  closeAllDropdowns();
  openModal('modalAdmin');
  await loadAdminUsers();
}

async function loadAdminUsers() {
  const tbody = document.getElementById('adminUsersTableBody');
  if (!tbody) return;

  tbody.innerHTML = `
    <tr>
      <td colspan="4" style="text-align: center; padding: 24px; color: var(--text-dim);">
        <div style="display: inline-block; width: 18px; height: 18px; border: 2px solid var(--border-color); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
        <span style="margin-left: 8px;">Carregando usuários...</span>
      </td>
    </tr>
  `;

  try {
    const res = await apiFetch('/api/admin/users');
    if (res.ok) {
      adminUsersList = await res.json();
      renderAdminUsersTable();
    } else {
      tbody.innerHTML = `<tr><td colspan="4" style="color: var(--danger); text-align: center; padding: 16px;">Erro ao carregar lista de usuários.</td></tr>`;
    }
  } catch (err) {
    console.error('Erro ao carregar usuários:', err);
    tbody.innerHTML = `<tr><td colspan="4" style="color: var(--danger); text-align: center; padding: 16px;">Erro de conexão ao carregar usuários.</td></tr>`;
  }
}

function renderAdminUsersTable() {
  const tbody = document.getElementById('adminUsersTableBody');
  if (!tbody) return;

  if (adminUsersList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 16px; color: var(--text-dim);">Nenhum usuário cadastrado além do administrador.</td></tr>`;
    return;
  }

  tbody.innerHTML = '';
  adminUsersList.forEach(u => {
    const tr = document.createElement('tr');
    const isMainAdmin = u.username.toLowerCase() === 'admin';
    const isCurrent = state.currentUser && state.currentUser.id === u.id;

    const perms = u.permissions || {};
    const pillHome = `<span class="perm-pill ${perms.home ? 'granted' : ''}">🏠 Home</span>`;
    const pillWork = `<span class="perm-pill ${perms.work ? 'granted' : ''}">💼 Trabalho</span>`;
    const pillMusic = `<span class="perm-pill ${perms.music ? 'granted' : ''}">🎵 Música</span>`;
    const pillPersonal = `<span class="perm-pill ${perms.personal !== false ? 'granted' : ''}">👤 Pessoal</span>`;

    const profileBadge = u.is_admin
      ? `<span class="glpi-status-badge active" style="font-size: 0.68rem;">⭐ Admin</span>`
      : `<span class="glpi-status-badge neutral" style="font-size: 0.68rem;">Usuário</span>`;

    tr.innerHTML = `
      <td>
        <div style="font-weight: 600; color: var(--text-main);">${escapeHtml(u.name || u.username)}</div>
        <div style="font-size: 0.75rem; color: var(--text-dim); font-family: monospace;">@${escapeHtml(u.username)} ${isCurrent ? '<span style="color:var(--primary); font-weight:600;">(você)</span>' : ''}</div>
      </td>
      <td>${profileBadge}</td>
      <td>
        ${pillHome}
        ${pillWork}
        ${pillMusic}
        ${pillPersonal}
      </td>
      <td style="text-align: right; white-space: nowrap;">
        <button class="btn btn-secondary btn-sm" onclick="openEditUserModal(${u.id})" title="Editar permissões" style="padding: 4px 10px; height: 28px; margin-right: 4px;">
          <i data-lucide="edit-3" style="width: 13px; height: 13px;"></i>
          <span>Editar</span>
        </button>
        ${!isMainAdmin && !isCurrent ? `
          <button class="btn btn-secondary btn-sm" onclick="deleteUser(${u.id}, '${escapeQuotes(u.username)}')" title="Excluir usuário" style="padding: 4px 8px; height: 28px; color: var(--danger);">
            <i data-lucide="trash-2" style="width: 13px; height: 13px;"></i>
          </button>
        ` : ''}
      </td>
    `;
    tbody.appendChild(tr);
  });

  refreshIcons();
}

async function handleCreateUserSubmit(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const nameInput = document.getElementById('newUserFullName');
  const userInput = document.getElementById('newUsername');
  const passInput = document.getElementById('newUserPassword');
  const pHome = document.getElementById('permHome');
  const pWork = document.getElementById('permWork');
  const pMusic = document.getElementById('permMusic');
  const pPersonal = document.getElementById('permPersonal');
  const pAdmin = document.getElementById('permAdmin');
  const errorEl = document.getElementById('adminCreateUserError');
  const btnSubmit = document.getElementById('btnCreateUserSubmit');

  if (errorEl) errorEl.style.display = 'none';

  const name = nameInput ? nameInput.value.trim() : '';
  const username = userInput ? userInput.value.trim().toLowerCase() : '';
  const password = passInput ? passInput.value : '';

  if (!name || !username || !password) {
    if (errorEl) {
      errorEl.textContent = 'Preencha todos os campos obrigatórios.';
      errorEl.style.display = 'block';
    }
    return;
  }

  const payload = {
    name,
    username,
    password,
    is_admin: Boolean(pAdmin && pAdmin.checked),
    can_view_home: Boolean(pHome && pHome.checked),
    can_view_work: Boolean(pWork && pWork.checked),
    can_view_music: Boolean(pMusic && pMusic.checked),
    can_view_personal: Boolean(!pPersonal || pPersonal.checked)
  };

  const originalHtml = btnSubmit.innerHTML;
  btnSubmit.disabled = true;
  btnSubmit.innerHTML = `<span>Criando...</span>`;

  try {
    const res = await apiFetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      showToast(`Usuário "${username}" criado com sucesso! 🎉`);
      if (nameInput) nameInput.value = '';
      if (userInput) userInput.value = '';
      if (passInput) passInput.value = '';
      if (pAdmin) pAdmin.checked = false;
      const details = document.getElementById('detailsNewUser');
      if (details) details.open = false;
      await loadAdminUsers();
    } else {
      let detail = 'Erro ao criar usuário.';
      try {
        const err = await res.json();
        if (err.detail) detail = err.detail;
      } catch (_) {}
      if (errorEl) {
        errorEl.textContent = detail;
        errorEl.style.display = 'block';
      }
    }
  } catch (err) {
    console.error('Erro na criação de usuário:', err);
    if (errorEl) {
      errorEl.textContent = 'Erro ao conectar ao servidor.';
      errorEl.style.display = 'block';
    }
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.innerHTML = originalHtml;
    refreshIcons();
  }
}

function openEditUserModal(userId) {
  const user = adminUsersList.find(u => u.id === userId);
  if (!user) return;

  const errorEl = document.getElementById('editUserError');
  if (errorEl) errorEl.style.display = 'none';

  document.getElementById('editUserId').value = user.id;
  document.getElementById('editUserFullName').value = user.name || user.username;
  document.getElementById('editUsernameDisplay').value = user.username;
  document.getElementById('editUserNewPassword').value = '';

  const perms = user.permissions || {};
  document.getElementById('editPermHome').checked = Boolean(perms.home);
  document.getElementById('editPermWork').checked = Boolean(perms.work);
  document.getElementById('editPermMusic').checked = Boolean(perms.music);
  const editPermPersonalEl = document.getElementById('editPermPersonal');
  if (editPermPersonalEl) editPermPersonalEl.checked = perms.personal !== false;
  
  const permAdminEl = document.getElementById('editPermAdmin');
  permAdminEl.checked = Boolean(user.is_admin);
  if (user.username.toLowerCase() === 'admin') {
    permAdminEl.disabled = true;
  } else {
    permAdminEl.disabled = false;
  }

  openModal('modalEditUser');
  refreshIcons();
}

async function handleEditUserSubmit(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  const userId = document.getElementById('editUserId').value;
  const name = document.getElementById('editUserFullName').value.trim();
  const password = document.getElementById('editUserNewPassword').value;
  const pHome = document.getElementById('editPermHome').checked;
  const pWork = document.getElementById('editPermWork').checked;
  const pMusic = document.getElementById('editPermMusic').checked;
  const pPersonalEl = document.getElementById('editPermPersonal');
  const pPersonal = pPersonalEl ? pPersonalEl.checked : true;
  const pAdmin = document.getElementById('editPermAdmin').checked;
  const errorEl = document.getElementById('editUserError');
  const btnSubmit = document.getElementById('btnEditUserSubmit');

  if (errorEl) errorEl.style.display = 'none';

  const payload = {
    name,
    is_admin: pAdmin,
    can_view_home: pHome,
    can_view_work: pWork,
    can_view_music: pMusic,
    can_view_personal: pPersonal
  };

  if (password && password.trim().length >= 4) {
    payload.password = password.trim();
  }

  const originalText = btnSubmit.textContent;
  btnSubmit.disabled = true;
  btnSubmit.textContent = 'Salvando...';

  try {
    const res = await apiFetch(`/api/admin/users/${userId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const data = await res.json();
      closeModal('modalEditUser');
      showToast('Permissões do usuário atualizadas com sucesso! 🛡️');

      if (state.currentUser && state.currentUser.id === parseInt(userId, 10)) {
        state.currentUser = data.user;
        updateUserDisplay();
        applyUserPermissions(data.user);
      }

      await loadAdminUsers();
    } else {
      let detail = 'Erro ao atualizar permissões.';
      try {
        const err = await res.json();
        if (err.detail) detail = err.detail;
      } catch (_) {}
      if (errorEl) {
        errorEl.textContent = detail;
        errorEl.style.display = 'block';
      }
    }
  } catch (err) {
    console.error('Erro na atualização de permissões:', err);
    if (errorEl) {
      errorEl.textContent = 'Erro ao conectar ao servidor.';
      errorEl.style.display = 'block';
    }
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = originalText;
    refreshIcons();
  }
}

async function deleteUser(userId, username) {
  if (!confirm(`Tem certeza que deseja excluir o usuário "${username}"?`)) return;

  try {
    const res = await apiFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Usuário "${username}" excluído com sucesso.`);
      await loadAdminUsers();
    } else {
      const err = await res.json();
      alert(err.detail || 'Não foi possível excluir o usuário.');
    }
  } catch (err) {
    console.error('Erro ao excluir usuário:', err);
    alert('Erro de conexão ao excluir usuário.');
  }
}

function updatePortalKPIs() {
  const kpiLinks = document.getElementById('portalKpiLinks');
  const kpiClicks = document.getElementById('portalKpiClicks');
  const kpiCategories = document.getElementById('portalKpiCategories');
  const kpiFavorites = document.getElementById('portalKpiFavorites');
  const badgeUrlHub = document.getElementById('moduleUrlHubBadge');

  if (kpiLinks) kpiLinks.textContent = state.stats.total_links || 0;
  if (kpiClicks) kpiClicks.textContent = state.stats.total_clicks || 0;
  if (kpiCategories) kpiCategories.textContent = state.stats.total_categories || 0;
  if (kpiFavorites) kpiFavorites.textContent = state.stats.total_favorites || 0;

  if (badgeUrlHub) {
    badgeUrlHub.textContent = `${state.stats.total_links || 0} links • ${state.stats.total_categories || 0} pastas`;
  }
}

// -------------------------------------------------------------
// Navegação de Telas (Views)
// -------------------------------------------------------------
function switchView(viewName) {
  const user = state.currentUser;
  const isAdmin = Boolean(user && user.is_admin);
  const perms = user ? (user.permissions || { home: true, work: true, music: true, personal: true }) : { home: true, work: true, music: true, personal: true };

  // Validação de acesso por tela
  if (viewName === 'pageHome' && !isAdmin && !perms.home) {
    showToast('Você não tem permissão para acessar o ambiente Home.');
    viewName = 'home';
  } else if ((viewName === 'pageWork' || viewName === 'urlhub') && !isAdmin && !perms.work) {
    showToast('Você não tem permissão para acessar o ambiente de Trabalho.');
    viewName = 'home';
  } else if (viewName === 'pageMusic' && !isAdmin && !perms.music) {
    showToast('Você não tem permissão para acessar o ambiente de Música.');
    viewName = 'home';
  } else if ((viewName === 'pagePersonal' || viewName === 'contrabaixo') && !isAdmin && perms.personal === false) {
    showToast('Você não tem permissão para acessar o ambiente Pessoal.');
    viewName = 'home';
  }

  state.currentView = viewName;
  const views = [
    document.getElementById('viewLogin'),
    document.getElementById('viewHome'),
    document.getElementById('viewPageHome'),
    document.getElementById('viewPageWork'),
    document.getElementById('viewPageMusic'),
    document.getElementById('viewPagePersonal'),
    document.getElementById('viewUrlHub'),
    document.getElementById('viewContrabaixo')
  ];

  views.forEach(el => {
    if (el) el.classList.remove('active');
  });

  closeAllDropdowns();
  window.scrollTo({ top: 0, behavior: 'instant' });

  if (viewName === 'login') {
    const viewLogin = document.getElementById('viewLogin');
    if (viewLogin) viewLogin.classList.add('active');
    setTimeout(() => {
      const u = document.getElementById('loginUsername');
      if (u) u.focus();
    }, 150);
  } else if (viewName === 'home') {
    const viewHome = document.getElementById('viewHome');
    if (viewHome) viewHome.classList.add('active');
  } else if (viewName === 'pageHome') {
    const viewPageHome = document.getElementById('viewPageHome');
    if (viewPageHome) viewPageHome.classList.add('active');
  } else if (viewName === 'pageWork') {
    const viewPageWork = document.getElementById('viewPageWork');
    if (viewPageWork) viewPageWork.classList.add('active');
  } else if (viewName === 'pageMusic') {
    const viewPageMusic = document.getElementById('viewPageMusic');
    if (viewPageMusic) viewPageMusic.classList.add('active');
  } else if (viewName === 'pagePersonal') {
    const viewPagePersonal = document.getElementById('viewPagePersonal');
    if (viewPagePersonal) viewPagePersonal.classList.add('active');
  } else if (viewName === 'contrabaixo') {
    const viewContrabaixo = document.getElementById('viewContrabaixo');
    if (viewContrabaixo) viewContrabaixo.classList.add('active');
    initBassView();
  } else if (viewName === 'urlhub') {
    const viewUrlHub = document.getElementById('viewUrlHub');
    if (viewUrlHub) viewUrlHub.classList.add('active');
    if (state.links.length === 0) {
      loadLinks();
    } else {
      renderLinks();
    }
  }

  refreshIcons();
}

// -------------------------------------------------------------
// Dropdowns de Usuário & Modais Informativos
// -------------------------------------------------------------
function toggleUserDropdown(dropdownId) {
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;
  const isShown = dropdown.classList.contains('show');
  closeAllDropdowns();
  if (!isShown) {
    dropdown.classList.add('show');
  }
}

function closeAllDropdowns() {
  document.querySelectorAll('.user-dropdown').forEach(d => d.classList.remove('show'));
}

window.addEventListener('click', (e) => {
  if (!e.target.closest('.user-menu-wrapper')) {
    closeAllDropdowns();
  }
});

function openProjectInfoModal(type) {
  const titleEl = document.getElementById('projectInfoTitle');
  const bodyEl = document.getElementById('projectInfoBody');

  if (type === 'urlhub') {
    titleEl.textContent = 'URL Hub • Concentrador de Links';
    bodyEl.innerHTML = `
      <div style="line-height: 1.6; font-size: 0.9rem; color: var(--text-muted);">
        <p style="margin-bottom: 12px; color: var(--text-main);">
          O <strong>URL Hub</strong> é o seu concentrador e organizador inteligente de links, bookmarks e ferramentas digitais.
        </p>
        <ul style="padding-left: 20px; margin-bottom: 16px;">
          <li>Organização em pastas e categorias com cores personalizáveis;</li>
          <li>Nuvem de tags personalizáveis e busca em tempo real (Ctrl + K ou /);</li>
          <li>Auto-detecção de título e descrição de páginas web;</li>
          <li>Métricas de cliques e atalhos rápidos de navegação;</li>
          <li>Backup completo, importação e exportação de favoritos de navegadores (Chrome, Edge, Firefox).</li>
        </ul>
        <div style="padding: 10px 14px; border-radius: var(--radius-sm); background: var(--bg-tertiary); font-size: 0.8rem; border-left: 3px solid var(--primary);">
          🟢 <strong>Status:</strong> Módulo ativo e integrado com banco SQLite local.
        </div>
      </div>
    `;
  } else if (type === 'policy') {
    titleEl.textContent = 'Policy Audit • Auditoria de Firewalls';
    bodyEl.innerHTML = `
      <div style="line-height: 1.6; font-size: 0.9rem; color: var(--text-muted);">
        <p style="margin-bottom: 12px; color: var(--text-main);">
          O <strong>Policy Audit</strong> é o projeto central deste workspace, focado em auditoria automatizada de regras e políticas de firewalls corporativos.
        </p>
        <ul style="padding-left: 20px; margin-bottom: 16px;">
          <li>Análise estática de regras e matrizes de permissão;</li>
          <li>Detecção de redundâncias e sombras de regras;</li>
          <li>Verificação de conformidade com padrões de segurança;</li>
          <li>Geração de relatórios executivos e técnicos.</li>
        </ul>
        <div style="padding: 10px 14px; border-radius: var(--radius-sm); background: var(--bg-tertiary); font-size: 0.8rem; border-left: 3px solid var(--warning);">
          💡 <strong>Status:</strong> Módulo integrado ao workspace Antigravity. Os scripts de análise estão disponíveis na raiz do projeto.
        </div>
      </div>
    `;
  } else if (type === 'cloudflare') {
    titleEl.textContent = 'Cloudflare Tunnel • Acesso Remoto Seguro';
    bodyEl.innerHTML = `
      <div style="line-height: 1.6; font-size: 0.9rem; color: var(--text-muted);">
        <p style="margin-bottom: 12px; color: var(--text-main);">
          O <strong>Cloudflare Tunnel</strong> permite que você publique este portal e o URL Hub com segurança na internet com HTTPS e sem abrir portas no roteador.
        </p>
        <div style="padding: 12px; background: var(--bg-tertiary); border-radius: var(--radius-sm); font-family: monospace; font-size: 0.82rem; margin-bottom: 14px;">
          cloudflared tunnel --url http://localhost:8000
        </div>
        <p style="font-size: 0.84rem; margin-bottom: 12px;">
          Ao rodar o comando acima no terminal, a Cloudflare gera uma URL pública criptografada (ex: <code>https://xxx.trycloudflare.com</code>) protegida por TLS e pela tela de login do portal.
        </p>
        <div style="padding: 10px 14px; border-radius: var(--radius-sm); background: var(--bg-tertiary); font-size: 0.8rem; border-left: 3px solid var(--primary);">
          🔒 <strong>Segurança:</strong> Graças à tela de login adicionada, mesmo com o túnel público ativo, somente quem possuir suas credenciais consegue acessar os links e dados.
        </div>
      </div>
    `;
  }

  openModal('modalProjectInfo');
  refreshIcons();
}

// -------------------------------------------------------------
// Inicialização de Tema (Dark / Light)
// -------------------------------------------------------------
function initTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  updateThemeIcon();
}

function toggleTheme() {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('urlhub_theme', state.theme);
  updateThemeIcon();
  showToast(state.theme === 'dark' ? 'Modo Escuro ativado 🌙' : 'Modo Claro ativado ☀️');
}

function updateThemeIcon() {
  document.querySelectorAll('.themeIcon').forEach(icon => {
    icon.setAttribute('data-lucide', state.theme === 'dark' ? 'sun' : 'moon');
  });
  refreshIcons();
}

// -------------------------------------------------------------
// Event Listeners e Atalhos Globais
// -------------------------------------------------------------
function setupEventListeners() {
  // Atalhos de teclado
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA')) {
      if (state.currentView === 'urlhub') {
        e.preventDefault();
        const searchInput = document.getElementById('globalSearchInput');
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }
    }
    if (e.key === 'Escape') {
      closeAllModals();
      closeAllDropdowns();
    }
  });

  // Busca instantânea com debounce
  const searchInput = document.getElementById('globalSearchInput');
  if (searchInput) {
    let searchTimeout;
    searchInput.addEventListener('input', (e) => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        state.searchQuery = e.target.value.trim();
        loadLinks();
      }, 200);
    });
  }

  // Botões do Header do URL Hub
  const btnNewLink = document.getElementById('btnOpenNewLink');
  if (btnNewLink) btnNewLink.addEventListener('click', () => openNewLinkModal());

  const btnNewCat = document.getElementById('btnOpenNewCategory');
  if (btnNewCat) btnNewCat.addEventListener('click', () => openCategoryModal());

  const btnBackup = document.getElementById('btnOpenImportExport');
  if (btnBackup) btnBackup.addEventListener('click', () => openModal('modalImportExport'));

  const btnMobile = document.getElementById('btnMobileMenu');
  if (btnMobile) {
    btnMobile.addEventListener('click', () => {
      document.getElementById('appSidebar').classList.toggle('open');
    });
  }

  const btnMobileBass = document.getElementById('btnMobileBassMenu');
  if (btnMobileBass) {
    btnMobileBass.addEventListener('click', () => {
      const bs = document.getElementById('bassSidebar');
      if (bs) bs.classList.toggle('open');
    });
  }

  const bassSearchInput = document.getElementById('bassSearchInput');
  if (bassSearchInput) {
    bassSearchInput.addEventListener('input', (e) => {
      state.bassSearchQuery = e.target.value.trim().toLowerCase();
      renderBassSidebar();
    });
  }

  // Formulários
  const formLink = document.getElementById('formLink');
  if (formLink) {
    formLink.addEventListener('submit', handleSaveLink);
  }
  const formCategory = document.getElementById('formCategory');
  if (formCategory) {
    formCategory.addEventListener('submit', handleSaveCategory);
  }

  // Ordenação
  const sortSelect = document.getElementById('sortBySelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      loadLinks();
    });
  }

  // Alternador de Visualização (Grade vs Lista)
  const btnGrid = document.getElementById('btnViewGrid');
  const btnList = document.getElementById('btnViewList');
  if (btnGrid && btnList) {
    btnGrid.addEventListener('click', () => setViewMode('grid'));
    btnList.addEventListener('click', () => setViewMode('list'));
    setViewMode(state.viewMode, false);
  }

  // Drag and drop para importação
  setupDropzone();
}

function setViewMode(mode, save = true) {
  state.viewMode = mode;
  if (save) localStorage.setItem('urlhub_view', mode);

  const container = document.getElementById('linksContainer');
  const btnGrid = document.getElementById('btnViewGrid');
  const btnList = document.getElementById('btnViewList');

  if (!container || !btnGrid || !btnList) return;

  if (mode === 'grid') {
    container.className = 'links-grid';
    btnGrid.classList.add('active');
    btnList.classList.remove('active');
  } else {
    container.className = 'links-list';
    btnList.classList.add('active');
    btnGrid.classList.remove('active');
  }
}

// -------------------------------------------------------------
// Carregamento de Dados da API
// -------------------------------------------------------------
async function loadAllData() {
  const hasPersonalAccess = state.currentUser && (state.currentUser.is_admin || !state.currentUser.permissions || state.currentUser.permissions.personal !== false);
  const hasWorkAccess = state.currentUser && (state.currentUser.is_admin || (state.currentUser.permissions && state.currentUser.permissions.work));

  const tasks = [];
  if (hasPersonalAccess) {
    tasks.push(loadBassLessons());
  }
  if (hasWorkAccess) {
    tasks.push(loadStats(), loadCategories(), loadTags(), loadLinks());
  }
  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

async function loadStats() {
  try {
    const res = await apiFetch('/api/stats');
    if (res.ok) {
      state.stats = await res.json();
      const bLinks = document.getElementById('badgeTotalLinks');
      const bFavs = document.getElementById('badgeTotalFavorites');
      const sClicks = document.getElementById('statTotalClicks');
      if (bLinks) bLinks.textContent = state.stats.total_links;
      if (bFavs) bFavs.textContent = state.stats.total_favorites;
      if (sClicks) sClicks.textContent = state.stats.total_clicks;
      updatePortalKPIs();
    }
  } catch (err) {
    console.error('Erro ao carregar estatísticas:', err);
  }
}

async function loadCategories() {
  try {
    const res = await apiFetch('/api/categories');
    if (res.ok) {
      state.categories = await res.json();
      renderCategoriesSidebar();
      populateCategorySelects();
    }
  } catch (err) {
    console.error('Erro ao carregar categorias:', err);
  }
}

async function loadTags() {
  try {
    const res = await apiFetch('/api/tags');
    if (res.ok) {
      state.tags = await res.json();
      renderTagsCloud();
    }
  } catch (err) {
    console.error('Erro ao carregar tags:', err);
  }
}

async function loadLinks() {
  const container = document.getElementById('linksContainer');
  if (!container) return;

  container.innerHTML = `
    <div style="grid-column: 1/-1; text-align: center; padding: 40px 0; color: var(--text-dim);">
      <div style="display: inline-block; width: 24px; height: 24px; border: 3px solid var(--border-color); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
      <p style="margin-top: 10px; font-size: 0.85rem;">Carregando links...</p>
    </div>
  `;

  try {
    const params = new URLSearchParams();
    if (state.searchQuery) params.set('q', state.searchQuery);
    if (state.sortBy) params.set('sort_by', state.sortBy);

    if (state.currentFilter.type === 'favorites') {
      params.set('favorite_only', 'true');
    } else if (state.currentFilter.type === 'popular') {
      params.set('sort_by', 'clicks');
    } else if (state.currentFilter.type === 'category' && state.currentFilter.value) {
      params.set('category_id', state.currentFilter.value);
    } else if (state.currentFilter.type === 'tag' && state.currentFilter.value) {
      params.set('tag', state.currentFilter.value);
    }

    params.set('_t', Date.now());

    const res = await apiFetch(`/api/links?${params.toString()}`);
    if (res.ok) {
      state.links = await res.json();
      renderLinks();
    } else {
      container.innerHTML = `<p style="grid-column: 1/-1; color: var(--danger); text-align: center;">Erro ao carregar os links.</p>`;
    }
  } catch (err) {
    console.error('Erro ao buscar links:', err);
    container.innerHTML = `<p style="grid-column: 1/-1; color: var(--danger); text-align: center;">Não foi possível conectar ao servidor.</p>`;
  }
}

// -------------------------------------------------------------
// Renderização
// -------------------------------------------------------------
function renderCategoriesSidebar() {
  const list = document.getElementById('categoriesList');
  if (!list) return;
  list.innerHTML = '';

  state.categories.forEach(cat => {
    const isSelected = state.currentFilter.type === 'category' && state.currentFilter.value === cat.id;
    const div = document.createElement('div');
    div.className = `sidebar-item ${isSelected ? 'active' : ''}`;
    div.onclick = () => navigateFilter('category', cat.id, cat.name);

    div.innerHTML = `
      <div class="sidebar-item-content">
        <span style="width: 10px; height: 10px; border-radius: 50%; background: ${cat.color || '#3b82f6'}; display: inline-block;"></span>
        <span>${escapeHtml(cat.name)}</span>
      </div>
      <div style="display: flex; align-items: center; gap: 4px;">
        <span class="sidebar-badge">${cat.link_count || 0}</span>
        <button class="btn-icon" style="width: 20px; height: 20px; opacity: 0.6;" onclick="event.stopPropagation(); editCategory(${cat.id}, '${escapeQuotes(cat.name)}', '${cat.color}')" title="Editar pasta">
          <i data-lucide="pencil" style="width: 12px; height: 12px;"></i>
        </button>
      </div>
    `;
    list.appendChild(div);
  });
  refreshIcons();
}

function renderTagsCloud() {
  const container = document.getElementById('tagsCloud');
  if (!container) return;
  container.innerHTML = '';

  if (state.tags.length === 0) {
    container.innerHTML = `<span style="font-size: 0.75rem; color: var(--text-dim); padding-left: 6px;">Nenhuma tag adicionada ainda.</span>`;
    return;
  }

  state.tags.slice(0, 15).forEach(t => {
    const isSelected = state.currentFilter.type === 'tag' && state.currentFilter.value === t.name;
    const badge = document.createElement('span');
    badge.className = `tag-badge ${isSelected ? 'active' : ''}`;
    if (isSelected) {
      badge.style.background = 'var(--primary)';
      badge.style.color = '#fff';
    }
    badge.textContent = `#${t.name} (${t.count})`;
    badge.onclick = () => navigateFilter('tag', t.name, `#${t.name}`);
    container.appendChild(badge);
  });
}

function renderLinks() {
  const container = document.getElementById('linksContainer');
  if (!container) return;
  container.innerHTML = '';

  if (state.links.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1/-1;">
        <div class="empty-state-icon">🔗</div>
        <h3 style="font-size: 1.15rem; font-weight: 600; margin-bottom: 6px; color: var(--text-main);">Nenhum link encontrado</h3>
        <p style="font-size: 0.86rem; max-width: 380px; margin-bottom: 16px;">
          ${state.searchQuery ? 'Nenhum resultado corresponde à sua pesquisa. Tente palavras diferentes.' : 'Esta pasta ainda não possui links cadastrados.'}
        </p>
        <button class="btn btn-primary" onclick="openNewLinkModal()">
          <i data-lucide="plus" style="width: 16px; height: 16px;"></i>
          <span>Cadastrar Link Agora</span>
        </button>
      </div>
    `;
    refreshIcons();
    return;
  }

  state.links.forEach(link => {
    const card = document.createElement('div');
    card.className = 'link-card';

    const tagsHtml = (link.tag_list || []).map(t => `
      <span class="tag-badge" onclick="event.stopPropagation(); navigateFilter('tag', '${escapeQuotes(t)}', '#${escapeQuotes(t)}')">#${escapeHtml(t)}</span>
    `).join('');

    const categoryHtml = link.category_name ? `
      <span class="category-tag">
        <span style="width: 8px; height: 8px; border-radius: 50%; background: ${link.category_color || '#3b82f6'};"></span>
        ${escapeHtml(link.category_name)}
      </span>
    ` : '';

    const favIconUrl = link.favicon;

    card.innerHTML = `
      <div class="link-card-header">
        <div class="link-favicon">
          <img src="${favIconUrl}" alt="favicon" onerror="this.onerror=null; this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2394a3b8%22 stroke-width=%222%22><circle cx=%2212%22 cy=%2212%22 r=%2210%22/><path d=%22M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20%22/><path d=%22M2 12h20%22/></svg>'">
        </div>
        <div class="link-header-info">
          <a href="${escapeHtml(link.url)}" target="_blank" class="link-title" onclick="handleLinkClick(${link.id}, '${escapeQuotes(link.url)}')">
            ${escapeHtml(link.title)}
          </a>
          <span class="link-domain">${escapeHtml(link.domain)}</span>
        </div>
        <button class="btn-icon ${link.is_favorite ? 'active-fav' : ''}" onclick="toggleFavoriteLink(${link.id})" title="${link.is_favorite ? 'Remover dos favoritos' : 'Favoritar link'}">
          <i data-lucide="star" style="width: 17px; height: 17px; fill: ${link.is_favorite ? '#f59e0b' : 'none'};"></i>
        </button>
      </div>

      <p class="link-desc">${escapeHtml(link.description || 'Sem descrição cadastrada.')}</p>

      <div class="link-meta-row">
        ${categoryHtml}
        ${tagsHtml}
      </div>

      <div class="link-footer">
        <span class="click-counter" title="Total de acessos">
          <i data-lucide="mouse-pointer-click" style="width: 14px; height: 14px; color: var(--text-dim);"></i>
          <span id="clickCount-${link.id}">${link.click_count || 0}</span> cliques
        </span>

        <div class="link-actions">
          <button class="btn-icon" onclick="copyToClipboard('${escapeQuotes(link.url)}')" title="Copiar URL">
            <i data-lucide="copy" style="width: 15px; height: 15px;"></i>
          </button>
          <a href="${escapeHtml(link.url)}" target="_blank" class="btn-icon" onclick="handleLinkClick(${link.id}, '${escapeQuotes(link.url)}')" title="Abrir link em nova aba">
            <i data-lucide="external-link" style="width: 15px; height: 15px;"></i>
          </a>
          <button class="btn-icon" onclick="openEditLinkModal(${link.id})" title="Editar link">
            <i data-lucide="pencil" style="width: 15px; height: 15px;"></i>
          </button>
          <button class="btn-icon" onclick="deleteLink(${link.id}, '${escapeQuotes(link.title)}')" title="Excluir link" style="color: var(--danger);">
            <i data-lucide="trash-2" style="width: 15px; height: 15px;"></i>
          </button>
        </div>
      </div>
    `;

    container.appendChild(card);
  });

  refreshIcons();
}

// -------------------------------------------------------------
// Navegação e Filtros do URL Hub
// -------------------------------------------------------------
function navigateFilter(type, value = null, label = null) {
  state.currentFilter = { type, value, label };

  // Atualizar visual da sidebar
  document.querySelectorAll('.sidebar-item').forEach(el => el.classList.remove('active'));
  const activeNav = document.querySelector(`[data-nav="${type}"]`);
  if (activeNav) activeNav.classList.add('active');

  // Atualizar título da visualização
  const titleEl = document.getElementById('currentViewText');
  const iconEl = document.getElementById('currentViewIcon');
  const subtitleEl = document.getElementById('currentViewSubtitle');

  if (titleEl && iconEl && subtitleEl) {
    if (type === 'all') {
      titleEl.textContent = 'Todos os Links';
      iconEl.setAttribute('data-lucide', 'compass');
      subtitleEl.textContent = 'Exibindo todos os links cadastrados no concentrador';
    } else if (type === 'favorites') {
      titleEl.textContent = 'Links Favoritos';
      iconEl.setAttribute('data-lucide', 'star');
      subtitleEl.textContent = 'Apenas os links que você marcou com estrela ⭐';
    } else if (type === 'popular') {
      titleEl.textContent = 'Mais Acessados';
      iconEl.setAttribute('data-lucide', 'flame');
      subtitleEl.textContent = 'Ordenados por volume de acessos e cliques 🔥';
    } else if (type === 'category') {
      titleEl.textContent = label || 'Categoria';
      iconEl.setAttribute('data-lucide', 'folder');
      subtitleEl.textContent = `Links pertencentes à pasta "${label}"`;
    } else if (type === 'tag') {
      titleEl.textContent = label || 'Tag';
      iconEl.setAttribute('data-lucide', 'hash');
      subtitleEl.textContent = `Links marcados com a tag ${label}`;
    }
  }

  refreshIcons();
  loadLinks();
}

// -------------------------------------------------------------
// Clique em Links & Métricas
// -------------------------------------------------------------
async function handleLinkClick(linkId, url) {
  try {
    const res = await apiFetch(`/api/links/${linkId}/click`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      const countEl = document.getElementById(`clickCount-${linkId}`);
      if (countEl) countEl.textContent = data.click_count;

      state.stats.total_clicks += 1;
      const sClicks = document.getElementById('statTotalClicks');
      if (sClicks) sClicks.textContent = state.stats.total_clicks;
      updatePortalKPIs();
    }
  } catch (err) {
    console.error('Erro ao registrar clique:', err);
  }
}

async function toggleFavoriteLink(linkId) {
  try {
    const res = await apiFetch(`/api/links/${linkId}/toggle-favorite`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      showToast(data.is_favorite ? 'Adicionado aos favoritos ⭐' : 'Removido dos favoritos');
      await Promise.all([loadStats(), loadLinks()]);
    }
  } catch (err) {
    console.error('Erro ao alternar favorito:', err);
  }
}

// -------------------------------------------------------------
// Manipulação de Links (Criar, Editar, Excluir)
// -------------------------------------------------------------
function openNewLinkModal() {
  populateCategorySelects();
  document.getElementById('modalLinkTitle').textContent = 'Adicionar Novo Link';
  document.getElementById('btnSaveLinkSubmit').textContent = 'Salvar Link';
  document.getElementById('linkId').value = '';
  document.getElementById('linkUrl').value = '';
  document.getElementById('linkTitle').value = '';
  document.getElementById('linkTags').value = '';
  document.getElementById('linkDescription').value = '';
  document.getElementById('linkFavorite').checked = false;

  if (state.currentFilter.type === 'category' && state.currentFilter.value) {
    document.getElementById('linkCategory').value = state.currentFilter.value;
  }

  openModal('modalLink');
  setTimeout(() => document.getElementById('linkUrl').focus(), 150);
}

function openEditLinkModal(linkId) {
  populateCategorySelects();

  const link = state.links.find(l => String(l.id) === String(linkId));
  if (!link) return;

  document.getElementById('modalLinkTitle').textContent = 'Editar Link';
  document.getElementById('btnSaveLinkSubmit').textContent = 'Atualizar Link';
  document.getElementById('linkId').value = link.id;
  document.getElementById('linkUrl').value = link.url;
  document.getElementById('linkTitle').value = link.title;
  document.getElementById('linkCategory').value = link.category_id !== null && link.category_id !== undefined ? String(link.category_id) : '';
  document.getElementById('linkTags').value = link.tags || '';
  document.getElementById('linkDescription').value = link.description || '';
  document.getElementById('linkFavorite').checked = Boolean(link.is_favorite);

  openModal('modalLink');
  setTimeout(() => document.getElementById('linkTitle').focus(), 150);
}

let isSavingLink = false;

async function handleSaveLink(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  if (isSavingLink) return;
  isSavingLink = true;

  const linkId = document.getElementById('linkId').value.trim();
  const url = document.getElementById('linkUrl').value.trim();
  const title = document.getElementById('linkTitle').value.trim();
  const categoryIdVal = document.getElementById('linkCategory').value;
  const categoryId = categoryIdVal !== '' && categoryIdVal !== null ? parseInt(categoryIdVal, 10) : null;
  const tags = document.getElementById('linkTags').value.trim();
  const description = document.getElementById('linkDescription').value.trim();
  const isFavorite = document.getElementById('linkFavorite').checked;

  if (!url) {
    isSavingLink = false;
    alert('Por favor, informe a URL do link.');
    document.getElementById('linkUrl').focus();
    return;
  }
  if (!title) {
    isSavingLink = false;
    alert('Por favor, informe o título do link.');
    document.getElementById('linkTitle').focus();
    return;
  }

  const payload = {
    title,
    url,
    category_id: categoryId,
    tags,
    description,
    is_favorite: isFavorite
  };

  const isEditing = Boolean(linkId);
  const endpoint = isEditing ? `/api/links/${linkId}` : '/api/links';
  const method = isEditing ? 'PUT' : 'POST';

  const btnSubmit = document.getElementById('btnSaveLinkSubmit');
  const originalText = btnSubmit.textContent;
  btnSubmit.disabled = true;
  btnSubmit.textContent = isEditing ? 'Atualizando...' : 'Salvando...';

  try {
    const res = await apiFetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      const savedLink = await res.json();
      closeModal('modalLink');
      showToast(isEditing ? 'Link atualizado com sucesso! ✅' : 'Link criado com sucesso! 🎉');

      state.links = state.links.filter(l => String(l.id) !== String(savedLink.id));
      if (isEditing) {
        state.links.push(savedLink);
      } else {
        state.links.unshift(savedLink);
      }
      renderLinks();

      await Promise.all([loadStats(), loadCategories(), loadTags(), loadLinks()]);
    } else {
      let errorMsg = 'Não foi possível salvar o link.';
      try {
        const err = await res.json();
        if (err.detail) {
          errorMsg = typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail);
        }
      } catch (_) {}
      alert('Erro ao salvar: ' + errorMsg);
    }
  } catch (err) {
    console.error('Erro ao salvar link:', err);
    alert('Erro de conexão ao salvar link. Verifique se o servidor está ativo.');
  } finally {
    isSavingLink = false;
    btnSubmit.disabled = false;
    btnSubmit.textContent = originalText;
  }
}

async function deleteLink(linkId, title) {
  if (!confirm(`Tem certeza que deseja excluir o link "${title}"?`)) return;

  try {
    const res = await apiFetch(`/api/links/${linkId}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Link removido com sucesso! 🗑️');
      await Promise.all([loadStats(), loadCategories(), loadTags(), loadLinks()]);
    }
  } catch (err) {
    console.error('Erro ao excluir:', err);
  }
}

// -------------------------------------------------------------
// Auto-detecção de Metadados (Scraping de Título e Descrição)
// -------------------------------------------------------------
async function handleUrlBlur() {
  const urlInput = document.getElementById('linkUrl');
  const titleInput = document.getElementById('linkTitle');
  if (urlInput && titleInput && urlInput.value.trim() && !titleInput.value.trim()) {
    await fetchMetadataFromInput();
  }
}

async function fetchMetadataFromInput() {
  const urlInput = document.getElementById('linkUrl');
  const titleInput = document.getElementById('linkTitle');
  const descInput = document.getElementById('linkDescription');
  const btnAuto = document.getElementById('btnAutoFetch');

  const rawUrl = urlInput ? urlInput.value.trim() : '';
  if (!rawUrl) {
    if (urlInput) urlInput.focus();
    return;
  }

  const originalContent = btnAuto.innerHTML;
  btnAuto.disabled = true;
  btnAuto.innerHTML = `<span>Buscando...</span>`;

  try {
    const res = await apiFetch('/api/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl })
    });

    if (res.ok) {
      const data = await res.json();
      if (titleInput && !titleInput.value.trim() && data.title) {
        titleInput.value = data.title;
      }
      if (descInput && !descInput.value.trim() && data.description) {
        descInput.value = data.description;
      }
      showToast('Dados obtidos da página com sucesso! ⚡');
    }
  } catch (err) {
    console.error('Erro ao buscar metadados:', err);
  } finally {
    btnAuto.disabled = false;
    btnAuto.innerHTML = originalContent;
    refreshIcons();
  }
}

// -------------------------------------------------------------
// Manipulação de Categorias
// -------------------------------------------------------------
function openCategoryModal(catId = null) {
  document.getElementById('categoryId').value = catId || '';
  document.getElementById('categoryName').value = '';
  document.getElementById('categoryColor').value = '#3b82f6';
  document.getElementById('modalCategoryTitle').textContent = catId ? 'Editar Pasta' : 'Nova Pasta';
  openModal('modalCategory');
  setTimeout(() => document.getElementById('categoryName').focus(), 150);
}

function editCategory(catId, name, color) {
  document.getElementById('categoryId').value = catId;
  document.getElementById('categoryName').value = name;
  document.getElementById('categoryColor').value = color || '#3b82f6';
  document.getElementById('modalCategoryTitle').textContent = 'Editar Pasta';
  openModal('modalCategory');
}

function selectColor(color) {
  const c = document.getElementById('categoryColor');
  if (c) c.value = color;
}

let isSavingCategory = false;

async function handleSaveCategory(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }

  if (isSavingCategory) return;
  isSavingCategory = true;

  const catId = document.getElementById('categoryId').value;
  const name = document.getElementById('categoryName').value.trim();
  const color = document.getElementById('categoryColor').value;

  if (!name) {
    isSavingCategory = false;
    alert('Por favor, informe o nome da pasta.');
    return;
  }

  const isEditing = Boolean(catId);
  const endpoint = isEditing ? `/api/categories/${catId}` : '/api/categories';
  const method = isEditing ? 'PUT' : 'POST';

  try {
    const res = await apiFetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color })
    });

    if (res.ok) {
      closeModal('modalCategory');
      showToast(isEditing ? 'Pasta atualizada! 📁' : 'Nova pasta criada! 📁');
      await Promise.all([loadCategories(), loadStats(), loadLinks()]);
    } else {
      const err = await res.json();
      alert(err.detail || 'Erro ao salvar categoria.');
    }
  } catch (err) {
    console.error('Erro ao salvar categoria:', err);
  } finally {
    isSavingCategory = false;
  }
}

function populateCategorySelects() {
  const select = document.getElementById('linkCategory');
  if (!select) return;
  select.innerHTML = '<option value="">Sem categoria (Geral)</option>';
  state.categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.name;
    select.appendChild(opt);
  });
}

// -------------------------------------------------------------
// Backup, Importação e Exportação
// -------------------------------------------------------------
async function handleExport(format = 'json') {
  try {
    const res = await apiFetch(`/api/export?format=${format}`);
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = format === 'html' ? 'favoritos_exportados.html' : 'urlhub_backup.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`Exportação ${format.toUpperCase()} baixada com sucesso! 📦`);
    } else {
      showToast('Erro ao exportar dados.');
    }
  } catch (err) {
    console.error('Erro na exportação:', err);
    showToast('Erro de conexão ao exportar.');
  }
}

function setupDropzone() {
  const dropzone = document.getElementById('dropzone');
  if (!dropzone) return;

  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('dragover');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    }, false);
  });

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length) uploadFile(files[0]);
  });
}

function handleFileSelected(event) {
  const files = event.target.files;
  if (files && files.length) {
    uploadFile(files[0]);
  }
}

async function uploadFile(file) {
  const statusEl = document.getElementById('importStatus');
  if (!statusEl) return;
  statusEl.style.display = 'block';
  statusEl.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px; color: var(--primary);">
      <div style="width: 16px; height: 16px; border: 2px solid var(--border-color); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
      <span>Processando arquivo "${escapeHtml(file.name)}"...</span>
    </div>
  `;

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await apiFetch('/api/import', {
      method: 'POST',
      body: formData
    });

    const data = await res.json();
    if (res.ok) {
      statusEl.innerHTML = `
        <div style="padding: 10px; border-radius: var(--radius-sm); background: rgba(16, 185, 129, 0.15); color: var(--success); border: 1px solid var(--success);">
          <strong>Importação concluída!</strong><br>
          ${data.imported_links} links e ${data.imported_categories} categorias adicionadas.
        </div>
      `;
      showToast('Favoritos importados com sucesso! 🎉');
      await Promise.all([loadStats(), loadCategories(), loadTags(), loadLinks()]);
    } else {
      statusEl.innerHTML = `<div style="color: var(--danger); padding: 8px;">Erro: ${data.detail || 'Falha ao importar.'}</div>`;
    }
  } catch (err) {
    console.error('Erro na importação:', err);
    statusEl.innerHTML = `<div style="color: var(--danger); padding: 8px;">Erro ao processar importação.</div>`;
  }
}

// -------------------------------------------------------------
// Utilidades, Modais e Toasts
// -------------------------------------------------------------
function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('show');
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove('show');
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop').forEach(m => m.classList.remove('show'));
}

function showToast(message) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <i data-lucide="check-circle" style="width: 18px; height: 18px; color: var(--success);"></i>
    <span>${escapeHtml(message)}</span>
  `;
  container.appendChild(toast);
  refreshIcons();

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast('URL copiada para a área de transferência! 📋');
  }).catch(() => {
    prompt('Copie o link abaixo:', text);
  });
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeQuotes(str) {
  if (!str) return '';
  return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// -------------------------------------------------------------
// Módulo Pessoal: Aulas de Contrabaixo (.md)
// -------------------------------------------------------------
async function initBassView() {
  if (!state.bassLessons || state.bassLessons.length === 0) {
    await loadBassLessons();
  } else {
    renderBassSidebar();
  }
  const target = state.bassActiveFilename || (state.bassLessons[0] && state.bassLessons[0].filename) || '00-INDICE.md';
  await selectBassLesson(target);
}

async function loadBassLessons() {
  try {
    const res = await apiFetch('/api/personal/contrabaixo/lessons');
    if (res.ok) {
      const data = await res.json();
      state.bassLessons = data.lessons || [];
      const badgeCount = document.getElementById('badgeBassLessonsCount');
      const totalFilesBadge = document.getElementById('bassTotalFilesBadge');
      if (badgeCount) badgeCount.textContent = `● Módulo Ativo • ${state.bassLessons.length} arquivos .md`;
      if (totalFilesBadge) totalFilesBadge.textContent = state.bassLessons.length;
      renderBassSidebar();
      updateBassProgressUI();
    }
  } catch (err) {
    console.error('Erro ao carregar aulas de contrabaixo:', err);
  }
}

function renderBassSidebar() {
  const container = document.getElementById('bassLessonsList');
  if (!container) return;

  const q = state.bassSearchQuery || '';
  const filtered = state.bassLessons.filter(l => {
    if (!q) return true;
    return (
      (l.title || '').toLowerCase().includes(q) ||
      (l.filename || '').toLowerCase().includes(q) ||
      (l.module || '').toLowerCase().includes(q) ||
      (l.level || '').toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div style="padding: 14px; font-size: 0.82rem; color: var(--text-dim); text-align: center;">Nenhuma aula encontrada.</div>`;
    return;
  }

  const grouped = new Map();
  filtered.forEach(lesson => {
    const mod = lesson.module || 'Aulas';
    if (!grouped.has(mod)) grouped.set(mod, []);
    grouped.get(mod).push(lesson);
  });

  container.innerHTML = '';
  grouped.forEach((lessons, moduleName) => {
    const groupDiv = document.createElement('div');
    groupDiv.className = 'bass-module-group';

    const header = document.createElement('div');
    header.className = 'sidebar-section-title';
    header.style.marginTop = '8px';
    header.style.marginBottom = '4px';
    header.innerHTML = `<span>${escapeHtml(moduleName)}</span>`;
    groupDiv.appendChild(header);

    lessons.forEach(lesson => {
      const isActive = lesson.filename === state.bassActiveFilename;
      const isDone = state.bassCompleted.includes(lesson.filename);
      const shortTitle = lesson.title.replace(/^Aula\s+\d+\s*[—-]\s*/i, '').replace(/^🎸\s*/, '');

      const item = document.createElement('div');
      item.className = `bass-lesson-item ${isActive ? 'active' : ''}`;
      item.title = `${lesson.title} (${lesson.filename})`;
      item.onclick = () => {
        selectBassLesson(lesson.filename);
        const bs = document.getElementById('bassSidebar');
        if (bs) bs.classList.remove('open');
      };

      item.innerHTML = `
        <span class="bass-lesson-num">${escapeHtml(lesson.number || 'MD')}</span>
        <span class="bass-lesson-title">${escapeHtml(shortTitle)}</span>
        ${lesson.number !== '00' ? `<span class="bass-check-dot ${isDone ? 'done' : ''}" title="${isDone ? 'Aula estudada' : 'Ainda não concluída'}">✓</span>` : ''}
      `;
      groupDiv.appendChild(item);
    });

    container.appendChild(groupDiv);
  });
}

async function selectBassLesson(filename) {
  const bodyEl = document.getElementById('bassMarkdownBody');
  const fileBadge = document.getElementById('bassActiveFilename');
  const metaEl = document.getElementById('bassActiveMeta');
  if (!bodyEl) return;

  state.bassActiveFilename = filename;
  localStorage.setItem('contrabaixo_last_lesson', filename);
  renderBassSidebar();

  bodyEl.innerHTML = `<p style="color: var(--text-dim);">Carregando ${escapeHtml(filename)}...</p>`;

  try {
    const res = await apiFetch(`/api/personal/contrabaixo/lessons/${encodeURIComponent(filename)}`);
    if (!res.ok) {
      bodyEl.innerHTML = `<p style="color: var(--danger);">Não foi possível carregar o arquivo <code>${escapeHtml(filename)}</code>.</p>`;
      return;
    }

    const data = await res.json();
    state.bassActiveContent = data.content || '';
    if (fileBadge) fileBadge.textContent = data.filename;
    if (metaEl) {
      const parts = [data.module, data.level, data.suggested_time].filter(Boolean);
      metaEl.textContent = parts.join(' · ');
    }

    bodyEl.innerHTML = renderMarkdownToHtml(state.bassActiveContent);

    // Intercepta links internos .md (ex: links do 00-INDICE.md) para abrir direto no visualizador
    bodyEl.querySelectorAll('a[href]').forEach(anchor => {
      const href = anchor.getAttribute('href') || '';
      if (href.toLowerCase().endsWith('.md') && !href.startsWith('http')) {
        anchor.addEventListener('click', (e) => {
          e.preventDefault();
          const targetFile = href.split('/').pop();
          const exists = state.bassLessons.some(l => l.filename === targetFile);
          if (exists) {
            selectBassLesson(targetFile);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            showToast(`Arquivo complementar "${targetFile}" não está nesta pasta.`);
          }
        });
      } else if (href.startsWith('http')) {
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
      }
    });

    updateBassNavButtons();
    updateBassProgressUI();
  } catch (err) {
    console.error('Erro ao abrir aula:', err);
    bodyEl.innerHTML = `<p style="color: var(--danger);">Erro ao carregar a aula.</p>`;
  }
}

function updateBassNavButtons() {
  const idx = state.bassLessons.findIndex(l => l.filename === state.bassActiveFilename);
  const prevBtn = document.getElementById('btnBassPrev');
  const nextBtn = document.getElementById('btnBassNext');
  if (prevBtn) prevBtn.disabled = idx <= 0;
  if (nextBtn) nextBtn.disabled = idx < 0 || idx >= state.bassLessons.length - 1;
}

function navigateBassLesson(delta) {
  const idx = state.bassLessons.findIndex(l => l.filename === state.bassActiveFilename);
  if (idx < 0) return;
  const nextIdx = idx + delta;
  if (nextIdx >= 0 && nextIdx < state.bassLessons.length) {
    selectBassLesson(state.bassLessons[nextIdx].filename);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function toggleCurrentBassLessonDone() {
  const filename = state.bassActiveFilename;
  if (!filename) return;
  const pos = state.bassCompleted.indexOf(filename);
  if (pos >= 0) {
    state.bassCompleted.splice(pos, 1);
    showToast('Aula desmarcada.');
  } else {
    state.bassCompleted.push(filename);
    showToast('Aula marcada como estudada! 🎸');
  }
  localStorage.setItem('contrabaixo_completed', JSON.stringify(state.bassCompleted));
  renderBassSidebar();
  updateBassProgressUI();
}

function updateBassProgressUI() {
  const studyLessons = state.bassLessons.filter(l => l.number !== '00');
  const total = studyLessons.length || 21;
  const doneCount = studyLessons.filter(l => state.bassCompleted.includes(l.filename)).length;

  const badge = document.getElementById('bassProgressBadge');
  if (badge) badge.textContent = `${doneCount} / ${total} estudadas`;

  const btnDone = document.getElementById('btnBassToggleDone');
  if (btnDone) {
    const isCurrentDone = state.bassCompleted.includes(state.bassActiveFilename);
    btnDone.classList.toggle('btn-primary', isCurrentDone);
    btnDone.classList.toggle('btn-secondary', !isCurrentDone);
    btnDone.innerHTML = isCurrentDone
      ? `<i data-lucide="check-circle-2" style="width: 15px; height: 15px;"></i><span>Estudada ✓</span>`
      : `<i data-lucide="check-circle" style="width: 15px; height: 15px;"></i><span>Marcar estudada</span>`;
    refreshIcons();
  }
}

function copyCurrentBassMarkdown() {
  if (!state.bassActiveContent) return;
  navigator.clipboard.writeText(state.bassActiveContent).then(() => {
    showToast(`Conteúdo de ${state.bassActiveFilename} copiado! 📋`);
  }).catch(() => {
    showToast('Não foi possível copiar automaticamente.');
  });
}

function renderMarkdownToHtml(markdownText) {
  if (window.marked && typeof window.marked.parse === 'function') {
    window.marked.setOptions({ gfm: true, breaks: false });
    return window.marked.parse(markdownText);
  }
  return fallbackMarkdownToHtml(markdownText);
}

function fallbackMarkdownToHtml(md) {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let html = [];
  let inCode = false;
  let codeLines = [];
  let inUl = false;
  let inOl = false;
  let tableRows = [];

  const flushLists = () => {
    if (inUl) { html.push('</ul>'); inUl = false; }
    if (inOl) { html.push('</ol>'); inOl = false; }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const rows = tableRows.filter(r => !/^\|?\s*[:\-| ]+\s*\|?$/.test(r));
    if (rows.length > 0) {
      html.push('<table>');
      rows.forEach((row, idx) => {
        const cells = row.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => inlineMarkdownToHtml(c.trim()));
        const tag = idx === 0 ? 'th' : 'td';
        html.push(`<tr>${cells.map(c => `<${tag}>${c}</${tag}>`).join('')}</tr>`);
      });
      html.push('</table>');
    }
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushLists();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      continue;
    }

    if (line.trim().startsWith('|') && line.includes('|')) {
      flushLists();
      tableRows.push(line.trim());
      continue;
    } else {
      flushTable();
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushLists();
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushLists();
      html.push('<hr>');
    } else if (trimmed.startsWith('#### ')) {
      flushLists();
      html.push(`<h4>${inlineMarkdownToHtml(trimmed.slice(5))}</h4>`);
    } else if (trimmed.startsWith('### ')) {
      flushLists();
      html.push(`<h3>${inlineMarkdownToHtml(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      flushLists();
      html.push(`<h2>${inlineMarkdownToHtml(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      flushLists();
      html.push(`<h1>${inlineMarkdownToHtml(trimmed.slice(2))}</h1>`);
    } else if (trimmed.startsWith('> ')) {
      flushLists();
      html.push(`<blockquote><p>${inlineMarkdownToHtml(trimmed.slice(2))}</p></blockquote>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (inOl) { html.push('</ol>'); inOl = false; }
      if (!inUl) { html.push('<ul>'); inUl = true; }
      html.push(`<li>${inlineMarkdownToHtml(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(trimmed)) {
      if (inUl) { html.push('</ul>'); inUl = false; }
      if (!inOl) { html.push('<ol>'); inOl = true; }
      html.push(`<li>${inlineMarkdownToHtml(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      flushLists();
      html.push(`<p>${inlineMarkdownToHtml(trimmed)}</p>`);
    }
  }

  flushLists();
  flushTable();
  if (inCode) {
    html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  return html.join('\n');
}

function inlineMarkdownToHtml(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}
