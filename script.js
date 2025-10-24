/* script.js - Lógica para Sala FORTUNY (modo lectura JSON local)
   - FullCalendar
   - EmailJS (notificaciones)
   - Panel ADMIN con acordeón por empleado y export/import JSON (descarga/lectura)
   - Export XLSX con SheetJS
   - Nota: El archivo data/solicitudes.json se carga en lectura; los cambios se guardan en localStorage.
*/

/* CONFIG EMAILJS: reemplaza por tus datos */
emailjs.init("Q6R8TiTO6mPO8Bzxt"); // public key
const SERVICE_ID = "service_6wnk6kc";
const TEMPLATE_ID = "template_lwbjymg";
const RRHH_EMAIL = "am.fortuny@honestgreens.com";

/* Constantes */
const DIAS_VACACIONES_TOTALES = 30;
const CALENDAR_START = '2025-10-01';
const CALENDAR_END = '2026-12-31';
const ADMIN_PASSWORD = 'sala2025';

/* Estado */
let isAdmin = false;
let selectedEventId = null;
let selectedDateISO = null;

/* Elementos DOM */
const empleadoSelect = document.getElementById('empleadoSelect');
const diasRestantesEl = document.getElementById('diasRestantes');
const employeesList = document.getElementById('employeesList');

const modal = document.getElementById('modal');
const closeModalBtn = document.getElementById('closeModal');
const tipoInput = document.getElementById('tipo');
const desdeInput = document.getElementById('desde');
const hastaInput = document.getElementById('hasta');
const comentariosInput = document.getElementById('comentarios');
const notifyCheckbox = document.getElementById('notifyCheckbox');
const emailWrap = document.getElementById('emailWrap');
const emailInput = document.getElementById('email');
const form = document.getElementById('solicitudForm');
const submitBtn = document.getElementById('submitBtn');
const saveChangesBtn = document.getElementById('saveChangesBtn');
const deleteBtn = document.getElementById('deleteBtn');
const cancelBtn = document.getElementById('cancelBtn');

const adminBtn = document.getElementById('adminBtn');
const adminModal = document.getElementById('adminModal');
const closeAdmin = document.getElementById('closeAdmin');
const closeAdminBtn = document.getElementById('closeAdminBtn');
const enterAdminBtn = document.getElementById('enterAdmin');
const adminPasswordInput = document.getElementById('adminPassword');
const adminMsg = document.getElementById('adminMsg');

const verTodosBtn = document.getElementById('verTodosBtn');
const reiniciarDiasBtn = document.getElementById('reiniciarDiasBtn');
const exportXlsxBtn = document.getElementById('exportXlsxBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const importJsonInput = document.getElementById('importJsonInput');

/* Storage helpers (localStorage primary for write operations) */
function obtenerEventos() {
  const raw = localStorage.getItem('og_events_json_v1');
  try { return raw ? JSON.parse(raw) : []; } catch(e){ return []; }
}
function guardarEventos(evts) {
  localStorage.setItem('og_events_json_v1', JSON.stringify(evts));
  window.dispatchEvent(new CustomEvent('data:changed'));
}
function obtenerDiasPara(empleado) {
  if (!empleado) return DIAS_VACACIONES_TOTALES;
  const key = 'og_dias_json_' + empleado;
  const raw = localStorage.getItem(key);
  if (raw === null) {
    localStorage.setItem(key, String(DIAS_VACACIONES_TOTALES));
    return DIAS_VACACIONES_TOTALES;
  }
  return Number(raw);
}
function guardarDiasPara(empleado, dias) {
  if (!empleado) return;
  const key = 'og_dias_json_' + empleado;
  localStorage.setItem(key, String(Math.max(0, Number(dias))));
  window.dispatchEvent(new CustomEvent('data:changed'));
}

/* Load initial data from data/solicitudes.json (read-only) into localStorage if empty */
async function cargarJSONInicial() {
  try {
    const resp = await fetch('./data/solicitudes.json', {cache: "no-store"});
    if (!resp.ok) {
      console.warn('No se encontró data/solicitudes.json, usando localStorage en blanco.');
      return;
    }
    const payload = await resp.json();
    if (payload && Array.isArray(payload.events) && payload.events.length) {
      // Only populate localStorage if empty
      const current = obtenerEventos();
      if (!current || current.length === 0) {
        guardarEventos(payload.events);
        // set days if provided
        if (payload.days && typeof payload.days === 'object') {
          Object.keys(payload.days).forEach(k => guardarDiasPara(k, payload.days[k]));
        }
        console.log('Datos iniciales cargados desde data/solicitudes.json');
      } else {
        console.log('localStorage ya contiene eventos; no se sobreescribe con JSON inicial.');
      }
    }
  } catch(err) {
    console.error('Error cargando JSON inicial:', err);
  }
}

/* Persist selected employee */
const storedEmpleado = localStorage.getItem('empleadoSeleccionado');
if (storedEmpleado) empleadoSelect.value = storedEmpleado;
function actualizarContadorDisplay(empleado) {
  diasRestantesEl.textContent = obtenerDiasPara(empleado || empleadoSelect.value || storedEmpleado || '');
}
actualizarContadorDisplay(empleadoSelect.value || storedEmpleado || '');
empleadoSelect.addEventListener('change', () => {
  const nombre = empleadoSelect.value;
  localStorage.setItem('empleadoSeleccionado', nombre);
  actualizarContadorDisplay(nombre);
  renderizarEventos();
});

/* FullCalendar init */
const calendarEl = document.getElementById('calendar');
const calendar = new FullCalendar.Calendar(calendarEl, {
  initialView: 'dayGridMonth',
  initialDate: CALENDAR_START,
  firstDay:1,
  headerToolbar: { left:'prev,next today', center:'title', right:''},
  validRange: { start: CALENDAR_START, end: CALENDAR_END },
  height: 'auto',
  dateClick: function(info){
    selectedEventId = null;
    selectedDateISO = info.dateStr;
    abrirModalConFecha(info.dateStr);
  },
  eventClick: function(info){
    const evRaw = info.event.extendedProps && info.event.extendedProps.raw ? info.event.extendedProps.raw : null;
    if (evRaw && evRaw.id) abrirModalEdicion(evRaw.id);
  },
  events:[]
});
calendar.render();

/* Modal handling */
notifyCheckbox.addEventListener('change', ()=> {
  emailWrap.style.display = notifyCheckbox.checked ? 'block' : 'none';
});
function abrirModalConFecha(fechaISO){
  modal.style.display = 'flex';
  document.getElementById('modalTitle').textContent = 'Nueva solicitud';
  desdeInput.value = fechaISO + 'T09:00';
  hastaInput.value = fechaISO + 'T18:00';
  tipoInput.value = '';
  comentariosInput.value = '';
  notifyCheckbox.checked = false;
  emailWrap.style.display = 'none';
  emailInput.value = '';
  selectedEventId = null;
  submitBtn.style.display = '';
  saveChangesBtn.style.display = 'none';
  deleteBtn.style.display = 'none';
}
function abrirModalEdicion(eventId){
  const evts = obtenerEventos();
  const ev = evts.find(x=>x.id===eventId);
  if (!ev) return alert('Evento no encontrado');
  selectedEventId = ev.id;
  modal.style.display = 'flex';
  document.getElementById('modalTitle').textContent = `Solicitud — ${ev.employee} (${ev.status})`;
  tipoInput.value = ev.type;
  desdeInput.value = ev.fromDate;
  hastaInput.value = ev.toDate;
  comentariosInput.value = ev.comments || '';
  notifyCheckbox.checked = !!ev.notifyEmail;
  emailWrap.style.display = notifyCheckbox.checked ? 'block' : 'none';
  emailInput.value = ev.email || '';
  submitBtn.style.display = 'none';
  saveChangesBtn.style.display = '';
  deleteBtn.style.display = '';
  actualizarBotonesAdminEnModal(ev);
}
function actualizarBotonesAdminEnModal(ev){
  const exist = document.getElementById('adminActionRow');
  if (exist) exist.remove();
  if (!isAdmin) return;
  const row = document.createElement('div');
  row.id = 'adminActionRow';
  row.style.marginTop = '10px';
  row.style.display = 'flex';
  row.style.gap = '8px';
  row.innerHTML = `<button id="approveBtn" class="action-btn action-approve">Aprobar</button>
                   <button id="rejectBtn" class="action-btn action-reject">Rechazar</button>
                   <div style="align-self:center;font-weight:700;margin-left:8px;color:${ev.status==='Aprobada' ? 'var(--status-approved)' : ev.status==='Rechazada' ? 'var(--status-rejected)' : 'var(--accent-dark)'}">${ev.status}</div>`;
  document.querySelector('.modal-content form').appendChild(row);
  document.getElementById('approveBtn').addEventListener('click', ()=> accionAprobarRechazar(ev.id,'Aprobada'));
  document.getElementById('rejectBtn').addEventListener('click', ()=> accionAprobarRechazar(ev.id,'Rechazada'));
}
function cerrarModal(){ modal.style.display='none'; const r=document.getElementById('adminActionRow'); if(r) r.remove(); }
closeModalBtn.addEventListener('click', cerrarModal);
cancelBtn.addEventListener('click',(e)=>{ e.preventDefault(); cerrarModal(); });
window.addEventListener('click', (e)=> { if(e.target===modal) cerrarModal(); });

/* Helpers */
function diasEntreInclusive(desdeISO,hastaISO){
  const d1=new Date(desdeISO), d2=new Date(hastaISO);
  const msDia=1000*60*60*24;
  return Math.floor((Date.UTC(d2.getFullYear(),d2.getMonth(),d2.getDate()) - Date.UTC(d1.getFullYear(),d1.getMonth(),d1.getDate()))/msDia)+1;
}
function nextDateISO(ymd){
  const d=new Date(ymd); d.setDate(d.getDate()+1); return d.toISOString().split('T')[0];
}
function colorParaEvento(type,status){
  const base = (type==='Vacaciones') ? getComputedStyle(document.documentElement).getPropertyValue('--vacaciones-dark').trim()
             : (type==='Día libre') ? getComputedStyle(document.documentElement).getPropertyValue('--libre-light').trim()
             : getComputedStyle(document.documentElement).getPropertyValue('--asuntos-mid').trim();
  const border = (status==='Aprobada') ? getComputedStyle(document.documentElement).getPropertyValue('--status-approved').trim()
               : (status==='Rechazada') ? getComputedStyle(document.documentElement).getPropertyValue('--status-rejected').trim()
               : '#b8926f';
  return { background: base, border: border };
}

/* Render events & employees */
function renderizarEventos(){
  calendar.getEvents().forEach(ev=>ev.remove());
  const evts=obtenerEventos();
  const empleadoActual = empleadoSelect.value || localStorage.getItem('empleadoSeleccionado') || '';
  evts.forEach(e=>{
    if(!isAdmin && empleadoActual && e.employee!==empleadoActual) return;
    const allDay = e.allDay;
    const start = allDay ? e.fromDate.split('T')[0] : e.fromDate;
    const evTitle = isAdmin ? `${e.employee} — ${e.type} (${e.status})` : `${e.employee}`;
    const colors = colorParaEvento(e.type,e.status);
    const fcEvent = {
      id: e.id,
      title: evTitle,
      start: start,
      end: allDay ? nextDateISO(e.toDate.split('T')[0]) : e.toDate,
      allDay: allDay,
      backgroundColor: colors.background,
      borderColor: colors.border,
      textColor: '#3d2f2a',
      extendedProps:{raw:e}
    };
    calendar.addEvent(fcEvent);
  });
  renderEmployeesPanel();
  if(!isAdmin) actualizarContadorDisplay(empleadoSelect.value || storedEmpleado || '');
}

/* Employees panel */
function getAllEmployees() {
  return Array.from(empleadoSelect.options).map(o=>o.value).filter(v=>v);
}
function renderEmployeesPanel(){
  const empleados = getAllEmployees();
  employeesList.innerHTML = '';
  empleados.forEach(emp=>{
    const dias = obtenerDiasPara(emp);
    const card = document.createElement('div');
    card.className = 'card-emp';
    card.innerHTML = `<div class="emp-head">
        <div>
          <div class="emp-name">${emp}</div>
          <div style="font-size:0.86rem;color:#7a6a5d">Vacaciones restantes</div>
        </div>
        <div style="text-align:right">
          <div class="emp-days">${dias}d</div>
          <div style="margin-top:8px"><button class="btn-mini" data-emp="${emp}">Ver solicitudes</button></div>
        </div>
      </div>
      <div class="accordion-content" id="acc-${emp.replace(/\s/g,'_')}">
      </div>`;
    employeesList.appendChild(card);

    const btn = card.querySelector('button[data-emp]');
    btn.addEventListener('click', ()=> toggleAccordion(emp));
  });
}

function toggleAccordion(emp){
  const el = document.getElementById(`acc-${emp.replace(/\s/g,'_')}`);
  if(!el) return;
  if(el.style.display === 'block') { el.style.display = 'none'; return; }
  renderEmployeeRequests(emp, el);
  el.style.display = 'block';
}

function renderEmployeeRequests(emp, containerEl){
  const evts = obtenerEventos().filter(e=>e.employee===emp);
  if(!evts.length) { containerEl.innerHTML = '<div class="small-muted">No hay solicitudes</div>'; return; }
  let html = `<table class="admin-table"><thead><tr><th>Tipo</th><th>Desde</th><th>Hasta</th><th>Días</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>`;
  evts.forEach(ev=>{
    html += `<tr>
      <td>${ev.type}</td>
      <td>${ev.fromDate.replace('T',' ')}</td>
      <td>${ev.toDate.replace('T',' ')}</td>
      <td>${ev.days}</td>
      <td style="font-weight:700;color:${ev.status==='Aprobada' ? 'var(--status-approved)' : ev.status==='Rechazada' ? 'var(--status-rejected)' : 'var(--accent-dark)'}">${ev.status}</td>
      <td>
        <button class="action-btn action-edit" data-id="${ev.id}">Editar</button>
        <button class="action-btn action-approve" data-id="${ev.id}">Aprobar</button>
        <button class="action-btn action-reject" data-id="${ev.id}">Rechazar</button>
        <button class="action-btn action-delete" data-id="${ev.id}">Eliminar</button>
      </td>
    </tr>`;
  });
  html += '</tbody></table>';
  containerEl.innerHTML = html;

  containerEl.querySelectorAll('.action-edit').forEach(b=> b.addEventListener('click', ()=> abrirModalEdicion(b.dataset.id)));
  containerEl.querySelectorAll('.action-approve').forEach(b=> b.addEventListener('click', ()=> accionAprobarRechazar(b.dataset.id,'Aprobada')));
  containerEl.querySelectorAll('.action-reject').forEach(b=> b.addEventListener('click', ()=> accionAprobarRechazar(b.dataset.id,'Rechazada')));
  containerEl.querySelectorAll('.action-delete').forEach(b=> b.addEventListener('click', ()=> {
    if(!confirm('¿Seguro que quieres eliminar esta solicitud?')) return;
    eliminarSolicitudPorId(b.dataset.id);
  }));
}

/* Create request */
form.addEventListener('submit', function(e){
  e.preventDefault();
  if(selectedEventId) return;
  const empleado = empleadoSelect.value;
  const tipo = tipoInput.value;
  const desde = desdeInput.value;
  const hasta = hastaInput.value;
  const comentarios = comentariosInput.value || '';
  const notify = notifyCheckbox.checked;
  const email = (notify && emailInput.value) ? emailInput.value.trim() : '';

  if(!empleado) { alert('Selecciona tu nombre.'); return; }
  if(!tipo) { alert('Selecciona tipo.'); return; }
  if(!desde || !hasta) { alert('Selecciona desde y hasta.'); return; }

  const diasSolicitados = diasEntreInclusive(desde,hasta);
  const disponibles = obtenerDiasPara(empleado);

  if(tipo==='Vacaciones' && diasSolicitados > disponibles){
    if(!confirm(`Atención: ${empleado} solo tiene ${disponibles} días disponibles. ¿Enviar de todos modos?`)) return;
  }

  const allDay = (desde.endsWith('T00:00') && (hasta.endsWith('T23:59') || hasta.endsWith('T24:00')));
  const id = 'evt_'+Date.now();
  const newEvent = {
    id, employee: empleado, type: tipo, fromDate: desde, toDate: hasta,
    comments: comentarios, days: diasSolicitados, allDay, createdAt: new Date().toISOString(),
    status:'Pendiente', notifyEmail: !!email, email: email || '', deducted:false
  };

  if(tipo==='Vacaciones') {
    const actuales = obtenerDiasPara(empleado);
    const nuevos = Math.max(0, actuales - diasSolicitados);
    guardarDiasPara(empleado, nuevos);
    newEvent.deducted = true;
  }

  const asunto = `[Solicitud] ${empleado} - ${tipo} (${newEvent.fromDate.split('T')[0]} → ${newEvent.toDate.split('T')[0]})`;
  const params = {
    employee: empleado, type: tipo, from_date: newEvent.fromDate, to_date: newEvent.toDate,
    comments: newEvent.comments, days_requested: newEvent.days,
    days_remaining_before: obtenerDiasPara(empleado) + (newEvent.deducted ? newEvent.days : 0),
    all_day: newEvent.allDay ? "Sí":"No", subject: asunto, to_email: RRHH_EMAIL
  };
  emailjs.send(SERVICE_ID, TEMPLATE_ID, params)
    .then(()=> {
      const evts = obtenerEventos();
      evts.push(newEvent);
      guardarEventos(evts);
      renderizarEventos();
      alert('Solicitud enviada y marcada como PENDIENTE.');
      cerrarModal();
      form.reset();
    })
    .catch(err=>{
      console.error('EmailJS error:',err);
      if(newEvent.deducted){
        const actuales = obtenerDiasPara(empleado);
        guardarDiasPara(empleado, actuales + newEvent.days);
      }
      alert('Error notificando a RRHH. No se guardó la solicitud.');
    });
});

/* Save changes */
saveChangesBtn.addEventListener('click', ()=>{
  if(!selectedEventId) return;
  const evts = obtenerEventos();
  const idx = evts.findIndex(x=>x.id===selectedEventId);
  if(idx===-1) return alert('Evento no encontrado.');
  const ev = evts[idx];

  const tipo = tipoInput.value;
  const desde = desdeInput.value;
  const hasta = hastaInput.value;
  const comentarios = comentariosInput.value || '';
  const notify = notifyCheckbox.checked;
  const email = (notify && emailInput.value) ? emailInput.value.trim() : '';

  if(!tipo || !desde || !hasta) { alert('Rellena tipo, desde y hasta.'); return; }
  const diasSolicitados = diasEntreInclusive(desde,hasta);

  if(ev.deducted){
    const actuales = obtenerDiasPara(ev.employee);
    const reverted = actuales + ev.days;
    const reaplicar = Math.max(0, reverted - (tipo==='Vacaciones' ? diasSolicitados : 0));
    guardarDiasPara(ev.employee, reaplicar);
    ev.deducted = (tipo==='Vacaciones');
  } else {
    if(!ev.deducted && tipo==='Vacaciones'){
      const actuales = obtenerDiasPara(ev.employee);
      const nuevos = Math.max(0, actuales - diasSolicitados);
      guardarDiasPara(ev.employee, nuevos);
      ev.deducted = true;
    }
  }

  ev.type = tipo; ev.fromDate = desde; ev.toDate = hasta; ev.comments = comentarios; ev.days = diasSolicitados;
  ev.notifyEmail = notify; ev.email = email || '';
  guardarEventos(evts);
  renderizarEventos();
  alert('Cambios guardados.');
  cerrarModal();
});

/* Delete */
function eliminarSolicitudPorId(id){
  const evts = obtenerEventos();
  const idx = evts.findIndex(x=>x.id===id);
  if(idx===-1) return alert('No encontrado');
  const ev = evts[idx];
  if(ev.deducted){
    const actuales = obtenerDiasPara(ev.employee);
    guardarDiasPara(ev.employee, actuales + ev.days);
  }
  evts.splice(idx,1);
  guardarEventos(evts);
  renderizarEventos();
  alert('Solicitud eliminada.');
  cerrarModal();
}
deleteBtn.addEventListener('click', ()=>{
  if(!selectedEventId) return;
  if(!confirm('¿Seguro que quieres eliminar esta solicitud?')) return;
  eliminarSolicitudPorId(selectedEventId);
});

/* Approve/Reject */
function accionAprobarRechazar(eventId,nuevoStatus){
  const evts = obtenerEventos();
  const idx = evts.findIndex(x=>x.id===eventId);
  if(idx===-1) return alert('No encontrado');
  const ev = evts[idx];

  if(nuevoStatus==='Rechazada' && ev.deducted){
    const actuales = obtenerDiasPara(ev.employee);
    guardarDiasPara(ev.employee, actuales + ev.days);
    ev.deducted = false;
  }
  if(nuevoStatus==='Aprobada' && !ev.deducted && ev.type==='Vacaciones'){
    const actuales = obtenerDiasPara(ev.employee);
    const nuevos = Math.max(0, actuales - ev.days);
    guardarDiasPara(ev.employee, nuevos);
    ev.deducted = true;
  }
  ev.status = nuevoStatus;
  guardarEventos(evts);
  renderizarEventos();

  const asunto = `Tu solicitud (${ev.type}) ha sido ${ev.status.toLowerCase()}`;
  const params = { employee: ev.employee, type: ev.type, from_date: ev.fromDate, to_date: ev.toDate, comments: ev.comments || '', days_requested: ev.days, status: ev.status, subject: asunto, to_email: RRHH_EMAIL };

  emailjs.send(SERVICE_ID, TEMPLATE_ID, params)
    .then(()=>{
      if(ev.notifyEmail && ev.email){
        const paramsEmp = {...params, to_email: ev.email, subject: asunto + ' - Sala FORTUNY'};
        return emailjs.send(SERVICE_ID, TEMPLATE_ID, paramsEmp)
          .then(()=> alert(`Solicitud ${ev.status.toLowerCase()} y notificación enviada a ${ev.email}`))
          .catch(err=> { console.error('Error a empleado',err); alert(`Estado cambiado pero fallo notificación al empleado.`); });
      } else {
        alert(`Solicitud ${ev.status.toLowerCase()} y notificación enviada a RRHH.`);
      }
    })
    .catch(err=> { console.error('Error RRHH',err); alert(`Estado cambiado pero error notificando a RRHH.`); });
}

/* Admin modal & panel */
adminBtn.addEventListener('click', ()=> {
  adminModal.style.display='flex';
  adminPasswordInput.value=''; adminMsg.textContent='';
});
closeAdmin.addEventListener('click', ()=> adminModal.style.display='none');
closeAdminBtn.addEventListener('click', ()=> adminModal.style.display='none');
enterAdminBtn.addEventListener('click', ()=> {
  const val = adminPasswordInput.value.trim();
  if(val === ADMIN_PASSWORD){
    isAdmin = true;
    localStorage.setItem('og_admin_json','1');
    adminModal.style.display='none';
    alert('Modo ADMIN activado.');
    mostrarVistaAdmin();
    renderizarEventos();
  } else {
    adminMsg.textContent='Clave incorrecta';
  }
});
if(localStorage.getItem('og_admin_json')==='1'){
  isAdmin = true;
  mostrarVistaAdmin();
}

function mostrarVistaAdmin(){
  document.getElementById('contador').innerHTML = 'Modo administrador — <button id="salirAdmin" class="btn-mini">Salir</button>';
  document.getElementById('salirAdmin').addEventListener('click', ()=> {
    isAdmin = false; localStorage.removeItem('og_admin_json');
    location.reload();
  });
  renderEmployeesPanel();
}

verTodosBtn.addEventListener('click', ()=>{
  getAllEmployees().forEach(emp=>{
    const el = document.getElementById(`acc-${emp.replace(/\s/g,'_')}`);
    if(el){
      renderEmployeeRequests(emp,el);
      el.style.display = 'block';
    }
  });
});

reiniciarDiasBtn.addEventListener('click', ()=>{
  if(!confirm('Reiniciar todos los días a 30?')) return;
  getAllEmployees().forEach(emp => guardarDiasPara(emp, DIAS_VACACIONES_TOTALES));
  renderizarEventos();
  alert('Días reiniciados.');
});

exportXlsxBtn.addEventListener('click', ()=> {
  const evts = obtenerEventos();
  if(!evts.length) return alert('No hay datos.');
  const rows = evts.map(e=>({ Empleado:e.employee, Tipo:e.type, Desde:e.fromDate, Hasta:e.toDate, Dias:e.days, Estado:e.status, Email:e.email || '', Comentarios:e.comments || '', Creado:e.createdAt }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Solicitudes');
  XLSX.writeFile(wb, 'solicitudes_fortuny.xlsx');
});

exportJsonBtn.addEventListener('click', ()=> {
  const evts = obtenerEventos();
  const dias = {};
  getAllEmployees().forEach(emp => dias[emp] = obtenerDiasPara(emp));
  const payload = { events: evts, days: dias, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'solicitudes_fortuny.json'; a.click();
  URL.revokeObjectURL(url);
});

/* Import JSON (user chooses file) */
importJsonInput.addEventListener('change', (e)=>{
  const f = e.target.files[0];
  if(!f) return;
  const r = new FileReader();
  r.onload = function(ev){
    try{
      const data = JSON.parse(ev.target.result);
      if(!data.events || typeof data.days !== 'object') return alert('JSON con formato inválido');
      guardarEventos(data.events);
      Object.keys(data.days).forEach(k => guardarDiasPara(k, data.days[k]));
      alert('Datos importados correctamente.');
      renderizarEventos();
    } catch(err){ console.error(err); alert('Error al leer JSON'); }
  };
  r.readAsText(f);
});

/* Listen data changed */
window.addEventListener('data:changed', ()=> renderizarEventos());

/* Utilities */
function getAllEmployees() { return Array.from(empleadoSelect.options).map(o=>o.value).filter(v=>v); }

/* Open edit from table */
function abrirModalEdicionFromTable(id){ abrirModalEdicion(id); }

/* Inicial load: try to load data/solicitudes.json into localStorage */
cargarJSONInicial().then(()=> { renderEmployeesPanel(); renderizarEventos(); });

/* render employees panel (definition reused) */
function renderEmployeesPanel(){
  const empleados = getAllEmployees();
  employeesList.innerHTML = '';
  empleados.forEach(emp=>{
    const dias = obtenerDiasPara(emp);
    const card = document.createElement('div');
    card.className = 'card-emp';
    card.innerHTML = `<div class="emp-head">
        <div>
          <div class="emp-name">${emp}</div>
          <div style="font-size:0.86rem;color:#7a6a5d">Vacaciones restantes</div>
        </div>
        <div style="text-align:right">
          <div class="emp-days">${dias}d</div>
          <div style="margin-top:8px"><button class="btn-mini" data-emp="${emp}">Ver solicitudes</button></div>
        </div>
      </div>
      <div class="accordion-content" id="acc-${emp.replace(/\s/g,'_')}"></div>`;
    employeesList.appendChild(card);
    const btn = card.querySelector('button[data-emp]');
    btn.addEventListener('click', ()=> toggleAccordion(emp));
  });
}

/* The rest of functions (toggleAccordion, renderEmployeeRequests, etc.) are already defined above and used */

