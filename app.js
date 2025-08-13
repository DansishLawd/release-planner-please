// Rollout Calendar App (vanilla JS + IndexedDB)
// v2-root6: Google CSV export + stable adds
(function(){
  const $ = (sel, el=document)=> el.querySelector(sel);
  const $$ = (sel, el=document)=> Array.from(el.querySelectorAll(sel));

  const DB_NAME = 'rolloutDB';
  const DB_VERSION = 1;
  let db = null;
  let uiBound = false;

  const CATEGORIES = [
    'Legal','Admin','Assets','Distribution','Pitching','Content','Ads','Community','Release Day','Post-Release','YouTube','TikTok'
  ];

  function closeDlg(dlg){ try{ dlg.close(); } catch(e){ dlg.removeAttribute && dlg.removeAttribute('open'); } }

  function openDB(){
    return new Promise((resolve, reject)=>{
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e)=>{
        const db = e.target.result;
        if(!db.objectStoreNames.contains('projects')){
          const p = db.createObjectStore('projects', { keyPath: 'id', autoIncrement: true });
          p.createIndex('by_name', 'name');
        }
        if(!db.objectStoreNames.contains('tasks')){
          const t = db.createObjectStore('tasks', { keyPath: 'id', autoIncrement: true });
          t.createIndex('by_project', 'projectId');
          t.createIndex('by_due', 'dueDate');
        }
      };
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error || new Error('IndexedDB open error'));
    });
  }

  function tx(store, mode='readonly'){
    if(!db) throw new Error('Storage unavailable');
    return db.transaction(store, mode).objectStore(store);
  }

  async function listProjects(){
    if(!db) return [];
    return new Promise((resolve, reject)=>{
      const store = tx('projects');
      const req = store.getAll();
      req.onsuccess = ()=> resolve(req.result || []);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function addProject(project){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const store = tx('projects','readwrite');
      const data = { ...project }; delete data.id; // let DB assign
      const req = store.add(data);
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function updateProject(project){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const store = tx('projects','readwrite');
      const req = store.put(project);
      req.onsuccess = ()=> resolve();
      req.onerror = ()=> reject(req.error);
    });
  }

  async function removeProject(projectId){
    if(!db) throw new Error('Storage unavailable');
    const tasks = await listTasks(projectId);
    await Promise.all(tasks.map(t=> deleteTask(t.id)));
    return new Promise((resolve, reject)=>{
      const store = tx('projects','readwrite');
      const req = store.delete(projectId);
      req.onsuccess = ()=> resolve();
      req.onerror = ()=> reject(req.error);
    });
  }

  async function listTasks(projectId){
    if(!db) return [];
    return new Promise((resolve, reject)=>{
      const store = tx('tasks').index('by_project');
      const req = store.getAll(projectId);
      req.onsuccess = ()=> resolve(req.result || []);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function addTask(task){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const store = tx('tasks','readwrite');
      const data = { ...task }; delete data.id; // IMPORTANT: autoincrement key
      const req = store.add(data);
      req.onsuccess = ()=> resolve(req.result);
      req.onerror = ()=> reject(req.error);
    });
  }

  async function addTasksBulk(tasks){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const t = db.transaction('tasks','readwrite');
      const store = t.objectStore('tasks');
      tasks.forEach(task=> { const d = { ...task }; delete d.id; store.add(d); });
      t.oncomplete = ()=> resolve();
      t.onerror = ()=> reject(t.error);
    });
  }

  async function updateTask(task){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const store = tx('tasks','readwrite');
      const req = store.put(task);
      req.onsuccess = ()=> resolve();
      req.onerror = ()=> reject(req.error);
    });
  }

  async function deleteTask(taskId){
    if(!db) throw new Error('Storage unavailable');
    return new Promise((resolve, reject)=>{
      const store = tx('tasks','readwrite');
      const req = store.delete(taskId);
      req.onsuccess = ()=> resolve();
      req.onerror = ()=> reject(req.error);
    });
  }

  // Helpers
  const today = new Date();
  function ymd(d){ return d.toISOString().slice(0,10); }
  function parseYMD(s){ const [y,m,d]=s.split('-').map(Number); return new Date(y, m-1, d); }
  function addDays(d, n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
  function startOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
  function monthDays(anchor){
    const first = startOfMonth(anchor);
    const start = new Date(first);
    const offset = (first.getDay()+6)%7; // Monday-first
    start.setDate(first.getDate()-offset);
    const days=[];
    for(let i=0;i<42;i++){ const x=new Date(start); x.setDate(start.getDate()+i); days.push(x); }
    return days;
  }
  function weekLabel(releaseDate, date){
    const D = parseYMD(releaseDate);
    const s = (d)=>{ const x=new Date(d); const off=(x.getDay()+6)%7; x.setDate(x.getDate()-off); x.setHours(0,0,0,0); return x; };
    const w = Math.round((s(date)-s(D))/(7*24*60*60*1000));
    if(w===0) return "Release Week";
    return w>0? `W+${w}` : `W${w}`;
  }
  function fmtDate(d){ return d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}); }

  const TEMPLATES = {
    single: [
      { title:"Deal memo signed", cat:"Legal", d:-42 },
      { title:"Split sheet finalized", cat:"Legal", d:-38 },
      { title:"Final master (24-bit WAV)", cat:"Assets", d:-35 },
      { title:"Cover art 3000x3000 ready", cat:"Assets", d:-35 },
      { title:"Distributor submission", cat:"Distribution", d:-28, details:"Upload to distributor; set release date & territories." },
      { title:"Apple/Spotify artist profiles checked", cat:"Admin", d:-25 },
      { title:"Pre-save link live", cat:"Distribution", d:-24 },
      { title:"Editorial pitch (Spotify for Artists)", cat:"Pitching", d:-14, details:"Write a strong story; choose genres/moods." },
      { title:"Teasers rolling (clips, BTS)", cat:"Content", d:-14 },
      { title:"UGC seed to 3 creators", cat:"Content", d:-10 },
      { title:"DM street team / close friends", cat:"Community", d:-6 },
      { title:"Finalize release-week captions", cat:"Content", d:-3 },
      { title:"Release day blast (all platforms)", cat:"Release Day", d:0 },
      { title:"Thank-you post & comments", cat:"Post-Release", d:2 },
      { title:"Playlist/blog follow-ups", cat:"Post-Release", d:7 },
      { title:"Alt cut / acoustic or remix", cat:"Post-Release", d:21 }
    ],
    ep: [
      { title:"All masters & sequencing locked", cat:"Assets", d:-56 },
      { title:"EP artwork & single covers ready", cat:"Assets", d:-49 },
      { title:"Distributor submission (EP)", cat:"Distribution", d:-42 },
      { title:"Lead single distributor submission", cat:"Distribution", d:-35 },
      { title:"Lead single editorial pitch", cat:"Pitching", d:-21 },
      { title:"Press: send EPK to blogs/radio", cat:"Pitching", d:-28 },
      { title:"Pre-add/Pre-save live", cat:"Distribution", d:-35 },
      { title:"Content calendar (2–4/wk)", cat:"Content", d:-35 },
      { title:"Lead single release", cat:"Release Day", d:-28 },
      { title:"2nd single distributor submission", cat:"Distribution", d:-21 },
      { title:"2nd single pitch", cat:"Pitching", d:-14 },
      { title:"EP release day blast", cat:"Release Day", d:0 },
      { title:"Week 1: follow-ups, UGC push", cat:"Post-Release", d:7 },
      { title:"Week 2–4: video/live/acoustic", cat:"Post-Release", d:21 }
    ],
    album: [
      { title:"All album masters + sequencing", cat:"Assets", d:-84 },
      { title:"Album artwork & booklet", cat:"Assets", d:-70 },
      { title:"Distributor submission (album)", cat:"Distribution", d:-60 },
      { title:"Single 1 distributor submission", cat:"Distribution", d:-56 },
      { title:"Single 1 pitch", cat:"Pitching", d:-42 },
      { title:"Press long-lead outreach", cat:"Pitching", d:-56 },
      { title:"Content calendar (3–5/wk)", cat:"Content", d:-56 },
      { title:"Single 1 release", cat:"Release Day", d:-42 },
      { title:"Single 2 distributor submission", cat:"Distribution", d:-35 },
      { title:"Single 2 pitch", cat:"Pitching", d:-21 },
      { title:"Album release day blast", cat:"Release Day", d:0 },
      { title:"Week 1: press & playlist follow-ups", cat:"Post-Release", d:7 },
      { title:"Week 2–6: videos/live/remixes", cat:"Post-Release", d:21 }
    ]
  };

  function generateTasksFor(project){
    const rel = parseYMD(project.releaseDate);
    const rows = TEMPLATES[project.type] || [];
    return rows.map(r=> ({
      projectId: project.id, title: r.title, details: r.details||'',
      category: r.cat, status: 'todo',
      dueDate: ymd(addDays(rel, r.d))
    }));
  }

  // State/UI
  let state = {
    projects: [], activeProjectId: null,
    monthAnchor: new Date(today.getFullYear(), today.getMonth(), 1),
    filters: { status: 'all', category: 'all', q: '' }
  };

  function setActiveProject(id){
    state.activeProjectId = id;
    render();
  }

  function renderProjects(){
    const list = $('#projects-list');
    list.innerHTML = '';
    state.projects.forEach(p=>{
      const el = document.createElement('div');
      el.className = 'project-item'+(p.id===state.activeProjectId?' active':'');
      el.innerHTML = `<div class="flex-1">
        <div>${p.name.replace(/[&<>\"']/g, m=> ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[m]))}</div>
        <div class="meta">${p.type[0].toUpperCase()+p.type.slice(1)} • Release ${fmtDate(parseYMD(p.releaseDate))}</div>
      </div>
      <button class="btn small" data-action="edit">Edit</button>
      <button class="btn small danger" data-action="remove">Delete</button>`;
      el.addEventListener('click', (e)=>{
        if(e.target.dataset.action==='edit'){
          openProjectModal(p);
          e.stopPropagation();
        } else if(e.target.dataset.action==='remove'){
          if(confirm('Delete project and all tasks?')){
            removeProject(p.id).then(loadAll).catch(alert);
          }
          e.stopPropagation();
        } else {
          setActiveProject(p.id);
        }
      });
      list.appendChild(el);
    });
  }

  function filteredTasks(tasks){
    const f = state.filters;
    const q = f.q.trim().toLowerCase();
    return tasks.filter(t=>{
      if(f.status!=='all' && t.status!==f.status) return false;
      if(f.category!=='all' && t.category!==f.category) return false;
      if(q && !(t.title.toLowerCase().includes(q) || (t.details||'').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a,b)=> a.dueDate.localeCompare(b.dueDate));
  }

  async function renderCalendar(){
    const proj = state.projects.find(p=> p.id===state.activeProjectId);
    const grid = $('#calendar-grid');
    const title = $('#cal-title');
    grid.innerHTML = '';
    if(!proj){ title.textContent = 'No project selected'; return; }
    const tasks = filteredTasks(await listTasks(proj.id));
    fillCategoryFilter(tasks);
    const days = monthDays(state.monthAnchor);
    title.textContent = state.monthAnchor.toLocaleDateString(undefined,{month:'long', year:'numeric'});
    days.forEach(d=>{
      const isCur = d.getMonth()===state.monthAnchor.getMonth();
      const el = document.createElement('div');
      el.className = 'day';
      const tasksToday = tasks.filter(t => t.dueDate===ymd(d));
      el.innerHTML = `<div class="date" style="opacity:${isCur?1:.5}">${d.getDate()} • ${weekLabel(proj.releaseDate, d)}</div>`;
      const wrap = document.createElement('div'); wrap.className='badges';
      tasksToday.forEach(t=>{
        const b = document.createElement('div');
        b.className = 'badge'+(t.status==='done'?' done':'');
        b.title = `${t.category} • ${t.details||''}`;
        b.textContent = t.title;
        b.addEventListener('click', (e)=>{ e.stopPropagation(); openTaskModal(t, proj); });
        wrap.appendChild(b);
      });
      el.appendChild(wrap);
      el.addEventListener('click', ()=> openTaskModal(null, proj, ymd(d))); // quick-add
      grid.appendChild(el);
    });
  }

  async function renderBoard(){
    const proj = state.projects.find(p=> p.id===state.activeProjectId);
    $('#col-todo').innerHTML = ''; $('#col-progress').innerHTML = ''; $('#col-done').innerHTML = '';
    if(!proj) return;
    const tasks = filteredTasks(await listTasks(proj.id));
    fillCategoryFilter(tasks);
    const cols = { todo: $('#col-todo'), progress: $('#col-progress'), done: $('#col-done') };
    tasks.forEach(t=>{
      const card = document.createElement('div');
      card.className='card';
      card.innerHTML = `<div class="title">${t.title.replace(/[&<>\"']/g, m=> ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[m]))}</div>
        <div class="meta"><span>${fmtDate(parseYMD(t.dueDate))}</span><span>${t.category}</span><span class="k">${t.status}</span></div>
        <div style="margin-top:6px;"><button class="btn small" data-action="edit">Edit</button>
        <button class="btn small" data-action="advance">Advance</button></div>`;
      card.querySelector('[data-action="edit"]').addEventListener('click', ()=> openTaskModal(t, proj));
      card.querySelector('[data-action="advance"]').addEventListener('click', async ()=>{
        t.status = t.status==='todo'?'progress':t.status==='progress'?'done':'todo';
        await updateTask(t); render();
      });
      cols[t.status].appendChild(card);
    });
  }

  async function renderTimeline(){
    const proj = state.projects.find(p=> p.id===state.activeProjectId);
    const list = $('#timeline-list'); list.innerHTML='';
    if(!proj) return;
    const tasks = filteredTasks(await listTasks(proj.id));
    fillCategoryFilter(tasks);
    const groups = {};
    tasks.forEach(t=> {
      const wl = weekLabel(proj.releaseDate, parseYMD(t.dueDate));
      if(!groups[wl]) groups[wl]=[]; groups[wl].push(t);
    });
    const ordered = Object.entries(groups).sort((a,b)=>{
      const toNum = (s)=> s[0]==='W' && s!=='Release Week' ? Number(s.replace('W+','').replace('W','')) : 0;
      return toNum(a[0])-toNum(b[0]);
    });
    ordered.forEach(([wl, rows])=>{
      const box = document.createElement('div'); box.className='time-group';
      const head = document.createElement('div'); head.className='time-head';
      head.innerHTML = `<div style="font-weight:600;">${wl}</div><div class="k">${rows.length} tasks</div>`;
      box.appendChild(head);
      rows.sort((a,b)=> a.dueDate.localeCompare(b.dueDate)).forEach(t=>{
        const row = document.createElement('div'); row.className='time-row';
        row.innerHTML = `<div>${t.title.replace(/[&<>\"']/g, m=> ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',\"'\":'&#39;'}[m]))}</div>
          <div class="k">${fmtDate(parseYMD(t.dueDate))}</div>
          <div class="k">${t.category}</div>
          <div><button class="btn small" data-action="edit">Edit</button></div>`;
        row.querySelector('[data-action="edit"]').addEventListener('click', ()=> openTaskModal(t, proj));
        box.appendChild(row);
      });
      list.appendChild(box);
    });
  }

  function fillCategoryFilter(tasks){
    const sel = $('#filter-category');
    const cur = sel.value;
    const set = new Set(tasks.map(t=> t.category));
    sel.innerHTML = '<option value="all">All</option>' + Array.from(set).sort().map(c=> `<option>${c}</option>`).join('');
    if(cur) sel.value = cur;
  }

  async function render(){
    renderProjects();
    const activeTab = $('.tab.active')?.dataset.view || 'calendar';
    if(activeTab==='calendar'){ await renderCalendar(); }
    if(activeTab==='board'){ await renderBoard(); }
    if(activeTab==='timeline'){ await renderTimeline(); }
    $('#year').textContent = new Date().getFullYear();
  }

  // Modals
  function openProjectModal(p=null){
    const dlg = $('#project-modal');
    const form = $('#project-form');
    form.reset();
    if(p){
      form.name.value = p.name;
      form.type.value = p.type;
      form.releaseDate.value = p.releaseDate;
      $('#create-project').textContent = 'Save';
    } else {
      form.releaseDate.value = ymd(new Date());
      $('#create-project').textContent = 'Create';
    }
    dlg.showModal();
    $('#cancel-project').onclick = ()=> closeDlg(dlg);
    form.onsubmit = async (e)=>{
      e.preventDefault();
      try{
        if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
        const f = new FormData(form);
        const name = (f.get('name')||'').trim() || 'Untitled Project';
        const type = f.get('type') || 'single';
        const releaseDate = f.get('releaseDate') || ymd(new Date());

        if(p){
          await updateProject({ id: p.id, name, type, releaseDate });
          closeDlg(dlg); await loadAll(); setActiveProject(p.id);
        } else {
          const id = await addProject({ name, type, releaseDate });
          const proj = { id, name, type, releaseDate };
          const g = generateTasksFor(proj);
          await addTasksBulk(g);
          closeDlg(dlg); await loadAll(); setActiveProject(id);
        }
      }catch(err){
        alert('Could not save project: ' + (err?.message || err));
        console.error(err);
      }
    };
  }

  function openTaskModal(task=null, project=null, presetDate=null){
    const dlg = $('#task-modal');
    const form = $('#task-form');
    $('#task-modal-title').textContent = task? 'Edit Task' : 'New Task';
    form.reset();
    const activeProject = project || state.projects.find(p=> p.id===state.activeProjectId);
    if(!activeProject){ alert('Create or select a project first.'); return; }

    const catSel = $('#task-category');
    catSel.innerHTML = CATEGORIES.map(c=> `<option>${c}</option>`).join('');
    if(task){
      form.id.value = task.id;
      form.title.value = task.title;
      form.details.value = task.details || '';
      form.status.value = task.status;
      form.category.value = task.category || CATEGORIES[0];
      form.dueDate.value = task.dueDate;
    } else {
      form.id.value='';
      form.title.value='';
      form.details.value='';
      form.status.value='todo';
      form.category.value=CATEGORIES[0];
      form.dueDate.value = presetDate || ymd(new Date());
      setTimeout(()=> form.querySelector('[name="title"]').focus(), 0);
    }
    dlg.showModal();
    $('#cancel-task').onclick = ()=> closeDlg(dlg);

    $('#delete-task').style.display = task? 'inline-block' : 'none';
    $('#delete-task').onclick = async (e)=>{
      e.preventDefault();
      if(task && confirm('Delete this task?')){
        await deleteTask(task.id); closeDlg(dlg); render();
      }
    };
    form.onsubmit = async (e)=>{
      e.preventDefault();
      try{
        if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
        const f = new FormData(form);
        const t = {
          id: task?.id,
          projectId: activeProject.id,
          title: (f.get('title')||'').trim() || 'Untitled task',
          details: (f.get('details')||'').trim(),
          category: f.get('category') || 'Admin',
          status: f.get('status') || 'todo',
          dueDate: f.get('dueDate') || ymd(new Date())
        };
        if(t.id){ await updateTask(t); } else { await addTask(t); }
        closeDlg(dlg); render();
      }catch(err){
        alert('Could not save task: ' + (err?.message || err));
        console.error(err);
      }
    };
  }

  // Export/Import
  async function exportCSV(){
    if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
    const proj = state.projects.find(p=> p.id===state.activeProjectId);
    if(!proj){ alert('Select a project first.'); return; }
    const tasks = await listTasks(proj.id);

    // Google Calendar CSV columns
    const header = ["Subject","Start Date","Start Time","End Date","End Time","All Day Event","Description","Location","Private"];
    function gDate(ymdStr){
      const d = parseYMD(ymdStr);
      const m = String(d.getMonth()+1).padStart(2,'0');
      const da = String(d.getDate()).padStart(2,'0');
      const y = d.getFullYear();
      return `${m}/${da}/${y}`; // MM/DD/YYYY
    }
    const rows = [header];
    tasks.forEach(t=>{
      const subject = `${t.category}: ${t.title}`;
      const startDate = gDate(t.dueDate);
      const endDate = startDate; // all-day single-day
      const allDay = "True";
      const desc = (t.details||"").replace(/\n/g," ");
      rows.push([subject,startDate,"",endDate,"",allDay,desc,"","True"]);
    });

    const csv = rows.map(r=> r.map(x=> `"${String(x).replace(/"/g,'""')}"`).join(',')).join('\n');
    downloadFile(csv, `rollout-${proj.name.replace(/[^a-z0-9-_]+/gi,'-').slice(0,64)}-google.csv`, 'text/csv');
  }

  async function exportICS(){
    if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
    const proj = state.projects.find(p=> p.id===state.activeProjectId);
    if(!proj){ alert('Select a project first.'); return; }
    const tasks = await listTasks(proj.id);
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Indie Rollout//Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
    tasks.forEach((t,i)=>{
      const d = parseYMD(t.dueDate);
      const y = d.getFullYear(), m=String(d.getMonth()+1).padStart(2,'0'), da=String(d.getDate()).padStart(2,'0');
      const dt = `${y}${m}${da}`;
      const uid = `rollout-${proj.id}-${i}@indie`;
      const summary = `${t.category}: ${t.title}`.replace(/\n/g,' ');
      const desc = (t.details||'').replace(/\n/g,' ');
      const esc = s => s.replace(/[,;]/g, ch => (ch===',' ? '\\,' : '\\;'));
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${uid}`);
      lines.push(`DTSTART;VALUE=DATE:${dt}`);
      lines.push(`DTEND;VALUE=DATE:${dt}`);
      lines.push(`SUMMARY:${esc(summary)}`);
      if(desc) lines.push(`DESCRIPTION:${esc(desc)}`);
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const ics = lines.join('\r\n');
    downloadFile(ics, `rollout-${state.activeProjectId}.ics`, 'text/calendar');
  }

  function downloadFile(content, filename, mime){
    const blob = new Blob([content], {type: mime+';charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  async function exportBackup(){
    if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
    const projects = await listProjects();
    const tasks = [];
    for(const p of projects){
      const t = await listTasks(p.id);
      tasks.push(...t);
    }
    downloadFile(JSON.stringify({projects, tasks}, null, 2), 'rollout-backup.json', 'application/json');
  }

  async function importBackup(file){
    if(!db){ alert('Storage is blocked. Please run from a local server or deploy to Vercel.'); return; }
    const text = await file.text();
    const data = JSON.parse(text);
    if(!data || !Array.isArray(data.projects) || !Array.isArray(data.tasks)) throw new Error('Invalid backup');
    await new Promise((resolve, reject)=>{
      const t = db.transaction(['projects','tasks'],'readwrite');
      t.objectStore('projects').clear();
      t.objectStore('tasks').clear();
      t.oncomplete=resolve; t.onerror=()=>reject(t.error);
    });
    await new Promise((resolve, reject)=>{
      const t = db.transaction(['projects','tasks'],'readwrite');
      const P = t.objectStore('projects'); const T = t.objectStore('tasks');
      data.projects.forEach(p=> P.add(p));
      data.tasks.forEach(x=> { const d = { ...x }; delete d.id; T.add(d); });
      t.oncomplete=resolve; t.onerror=()=>reject(t.error);
    });
    await loadAll();
  }

  // Bind events
  function bindUI(){
    if(uiBound) return; uiBound = true;
    $$('.tab').forEach(btn=> btn.addEventListener('click', (e)=>{
      $$('.tab').forEach(b=> b.classList.remove('active'));
      e.currentTarget.classList.add('active');
      const view = e.currentTarget.dataset.view;
      $('#calendar-view').classList.toggle('hidden', view!=='calendar');
      $('#board-view').classList.toggle('hidden', view!=='board');
      $('#timeline-view').classList.toggle('hidden', view!=='timeline');
      render();
    }));
    $('#cal-prev').addEventListener('click', ()=>{ state.monthAnchor.setMonth(state.monthAnchor.getMonth()-1); renderCalendar(); });
    $('#cal-next').addEventListener('click', ()=>{ state.monthAnchor.setMonth(state.monthAnchor.getMonth()+1); renderCalendar(); });
    $('#filter-status').addEventListener('change', (e)=>{ state.filters.status = e.target.value; render(); });
    $('#filter-category').addEventListener('change', (e)=>{ state.filters.category = e.target.value; render(); });
    $('#search').addEventListener('input', (e)=>{ state.filters.q = e.target.value; render(); });
    $('#btn-new-project').addEventListener('click', ()=> openProjectModal(null));
    $('#btn-add-task').addEventListener('click', ()=> openTaskModal(null));
    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-export-ics').addEventListener('click', exportICS);
    $('#btn-export-backup').addEventListener('click', exportBackup);
    $('#btn-import').addEventListener('click', ()=> $('#file-input').click());
    $('#file-input').addEventListener('change', (e)=>{
      const file = e.target.files[0]; if(!file) return;
      importBackup(file).catch(err=> alert('Import failed: '+(err?.message || err)));
      e.target.value='';
    });
    render();
  }

  async function loadAll(){
    state.projects = await listProjects();
    if(db && !state.projects.length){
      const demo = { name: 'Demo Artist — Debut Single', type:'single', releaseDate: ymd(addDays(new Date(), 21)) };
      const id = await addProject({ name: demo.name, type: demo.type, releaseDate: demo.releaseDate });
      const demoFull = { ...demo, id };
      const g = generateTasksFor(demoFull);
      await addTasksBulk(g);
      state.projects = await listProjects();
    }
    if(!state.activeProjectId && state.projects[0]) state.activeProjectId = state.projects[0].id;
    render();
  }

  // Init
  bindUI(); // bind immediately
  openDB().then(res=>{ db = res; loadAll(); })
           .catch(err=>{
             console.error('IndexedDB failed:', err);
             alert('Your browser blocked storage. If you opened this file directly, run a tiny server or deploy to Vercel.');
           });

})();