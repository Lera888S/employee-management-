'use strict';

const $ = selector => document.querySelector(selector);
const form = $('#employee-form');
const state = { employees: [], departments: [], positions: [], editId: null, toastTimer: null, searchTimer: null };
const FIELD_NAMES = {
  lastName: 'Фамилия', firstName: 'Имя', middleName: 'Отчество', birthDate: 'Дата рождения',
  passportNumber: 'Паспорт', phone: 'Телефон', email: 'Электронная почта', address: 'Адрес проживания',
  departmentId: 'Отдел', positionId: 'Должность', salary: 'Зарплата', hireDate: 'Дата приёма'
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
function money(value) {
  return `${new Intl.NumberFormat('ru-RU').format(Number(value || 0))} ₽`;
}
function dateText(value) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  return `${day}.${month}.${year}`;
}
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}
async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Ошибка запроса: ${response.status}`);
    error.fields = data.fields || {};
    throw error;
  }
  return data;
}
function setOptions(select, items, placeholder) {
  select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + items
    .map(item => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('');
}
async function loadMeta() {
  const data = await request('/api/meta');
  state.departments = data.departments;
  state.positions = data.positions;
  setOptions($('#department-filter'), data.departments, 'Все отделы');
  setOptions($('#position-filter'), data.positions, 'Все должности');
  setOptions($('#form-department'), data.departments, 'Выберите отдел');
  setOptions($('#form-position'), data.positions, 'Выберите должность');
}
function filtersQuery() {
  const params = new URLSearchParams();
  const search = $('#search').value.trim();
  if (search) params.set('search', search);
  if ($('#department-filter').value) params.set('departmentId', $('#department-filter').value);
  if ($('#position-filter').value) params.set('positionId', $('#position-filter').value);
  if ($('#status-filter').value) params.set('status', $('#status-filter').value);
  const query = params.toString();
  return query ? `?${query}` : '';
}
async function loadEmployees() {
  $('#employee-rows').innerHTML = '<tr><td class="table-message" colspan="10">Загрузка…</td></tr>';
  try {
    const data = await request(`/api/employees${filtersQuery()}`);
    state.employees = data.employees;
    renderEmployees(data);
  } catch (error) {
    $('#employee-rows').innerHTML = `<tr><td class="table-message" colspan="10">${escapeHtml(error.message)}</td></tr>`;
  }
}
function renderEmployees(data) {
  const { employees, stats } = data;
  $('#result-caption').textContent = `Сотрудников: ${stats.total} · Уволено: ${stats.dismissed || 0}`;
  $('#footer-count').textContent = `Показано записей: ${employees.length}`;
  if (!employees.length) {
    $('#employee-rows').innerHTML = '<tr><td class="table-message" colspan="10">По заданным условиям ничего не найдено</td></tr>';
    return;
  }
  $('#employee-rows').innerHTML = employees.map(employee => {
    const dismissed = employee.status === 'dismissed';
    const contacts = [
      `<span>${escapeHtml(employee.phone)}</span>`,
      employee.email ? `<span class="email-cell">${escapeHtml(employee.email)}</span>` : ''
    ].filter(Boolean).join('');
    const dismissedLabel = dismissed
      ? `<span class="dismissed-label">Уволен</span><small>с ${dateText(employee.dismissed_at)}</small>`
      : '';
    return `<tr class="${dismissed ? 'dismissed' : ''}">
      <td class="name-cell">${escapeHtml(employee.full_name)}${dismissedLabel}</td>
      <td class="date-cell">${dateText(employee.birth_date)}</td>
      <td class="passport-cell">${escapeHtml(employee.passport_number)}</td>
      <td class="phone-cell">${contacts}</td>
      <td class="address-cell">${escapeHtml(employee.address)}</td>
      <td class="department-cell">${escapeHtml(employee.department)}</td>
      <td class="position-cell">${escapeHtml(employee.position)}</td>
      <td class="salary-cell">${money(employee.salary)}</td>
      <td class="date-cell">${dateText(employee.hire_date)}</td>
      <td class="action-cell">
        <button class="row-button" type="button" data-edit="${employee.id}" ${dismissed ? 'disabled title="Уволенную запись нельзя редактировать"' : ''}>Изменить</button>
        <button class="row-button dismiss" type="button" data-dismiss="${employee.id}" ${dismissed ? 'disabled' : ''}>Уволить</button>
      </td>
    </tr>`;
  }).join('');
}
function setDateLimits() {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  form.elements.birthDate.max = today;
  form.elements.hireDate.max = today;
}
function maskPassport(value) {
  const digits = value.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 4)} ${digits.slice(4)}`;
}
function maskPhone(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  if (!digits.startsWith('7')) digits = `7${digits}`;
  digits = digits.slice(0, 11);
  const rest = digits.slice(1);
  let result = '+7';
  if (rest.length) result += ` (${rest.slice(0, 3)}`;
  if (rest.length >= 3) result += ')';
  if (rest.length > 3) result += ` ${rest.slice(3, 6)}`;
  if (rest.length > 6) result += `-${rest.slice(6, 8)}`;
  if (rest.length > 8) result += `-${rest.slice(8, 10)}`;
  return result;
}
function openModal(employee = null) {
  state.editId = employee ? employee.id : null;
  form.reset();
  $('#form-error').textContent = '';
  $('#modal-title').textContent = employee ? 'Изменить данные сотрудника' : 'Новый сотрудник';
  $('#save-employee').textContent = employee ? 'Сохранить изменения' : 'Сохранить';
  if (employee) {
    const mapping = {
      lastName: 'last_name', firstName: 'first_name', middleName: 'middle_name', birthDate: 'birth_date',
      passportNumber: 'passport_number', phone: 'phone', email: 'email', address: 'address',
      departmentId: 'department_id', positionId: 'position_id', salary: 'salary', hireDate: 'hire_date'
    };
    for (const [field, column] of Object.entries(mapping)) form.elements[field].value = employee[column] ?? '';
  }
  $('#modal').hidden = false;
  document.body.style.overflow = 'hidden';
  form.elements.lastName.focus();
}
function closeModal() {
  $('#modal').hidden = true;
  document.body.style.overflow = '';
  state.editId = null;
}
function showFieldErrors(fields) {
  const list = Object.entries(fields).map(([field, message]) =>
    `<li><b>${escapeHtml(FIELD_NAMES[field] || field)}:</b> ${escapeHtml(message)}</li>`
  ).join('');
  $('#form-error').innerHTML = list ? `<ul>${list}</ul>` : '';
}

$('#add-employee').addEventListener('click', () => openModal());
$('#close-modal').addEventListener('click', closeModal);
$('#cancel-modal').addEventListener('click', closeModal);
$('#modal').addEventListener('click', event => { if (event.target === $('#modal')) closeModal(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('#modal').hidden) closeModal(); });

form.addEventListener('input', event => {
  if (event.target.name === 'passportNumber') event.target.value = maskPassport(event.target.value);
  if (event.target.name === 'phone') event.target.value = maskPhone(event.target.value);
});

$('#employee-rows').addEventListener('click', async event => {
  const editButton = event.target.closest('[data-edit]');
  const dismissButton = event.target.closest('[data-dismiss]');
  if (editButton && !editButton.disabled) {
    const employee = state.employees.find(item => item.id === Number(editButton.dataset.edit));
    if (employee) openModal(employee);
  }
  if (dismissButton && !dismissButton.disabled) {
    const employee = state.employees.find(item => item.id === Number(dismissButton.dataset.dismiss));
    if (!employee) return;
    if (!confirm(`Отметить сотрудника «${employee.full_name}» как уволенного? Запись останется в списке.`)) return;
    try {
      await request(`/api/employees/${employee.id}/dismiss`, { method: 'POST' });
      showToast(`Запись «${employee.full_name}» отмечена как уволенная`);
      await loadEmployees();
    } catch (error) {
      showToast(error.message);
    }
  }
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  $('#form-error').textContent = '';
  const wasEditing = Boolean(state.editId);
  const data = Object.fromEntries(new FormData(form).entries());
  data.departmentId = Number(data.departmentId);
  data.positionId = Number(data.positionId);
  data.salary = Number(data.salary);
  const button = $('#save-employee');
  button.disabled = true;
  try {
    await request(state.editId ? `/api/employees/${state.editId}` : '/api/employees', {
      method: state.editId ? 'PUT' : 'POST',
      body: JSON.stringify(data)
    });
    closeModal();
    showToast(wasEditing ? 'Изменения сохранены' : 'Сотрудник добавлен');
    await loadEmployees();
  } catch (error) {
    showFieldErrors(error.fields || {});
    if (!Object.keys(error.fields || {}).length) $('#form-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$('#search').addEventListener('input', () => {
  clearTimeout(state.searchTimer);
  state.searchTimer = setTimeout(loadEmployees, 180);
});
['department-filter', 'position-filter', 'status-filter'].forEach(id => {
  $(`#${id}`).addEventListener('change', loadEmployees);
});
$('#reset-filters').addEventListener('click', () => {
  $('#search').value = '';
  $('#department-filter').value = '';
  $('#position-filter').value = '';
  $('#status-filter').value = '';
  loadEmployees();
});

(async function init() {
  setDateLimits();
  try {
    await loadMeta();
    await loadEmployees();
  } catch (error) {
    $('#employee-rows').innerHTML = `<tr><td class="table-message" colspan="10">Не удалось загрузить список: ${escapeHtml(error.message)}</td></tr>`;
  }
})();
