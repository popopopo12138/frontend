function renderStudentHomeClasses() {
  const select = $('student-term');
  const selected = select.value;
  const terms = [...new Set(state.classes.map(item => item.term).filter(Boolean))].sort().reverse();
  select.innerHTML = '<option value="">全部学期</option>' + terms.map(term => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
  select.value = terms.includes(selected) ? selected : '';
  const classes = select.value ? state.classes.filter(item => item.term === select.value) : state.classes;
  $('student-classes').innerHTML = classes.length ? classes.map(item => `<div class="student-class-row"><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.term || '学期未填写')}${item.schedule_label ? ' · ' + escapeHtml(item.schedule_label) : ''}</span></div><button type="button" class="student-link" data-student-class="${escapeHtml(item.id)}">查看班级 <span aria-hidden="true">→</span></button></div>`).join('') : '<p class="student-empty">还没有班级，加入班级后就能查看作业与成绩。</p>';
  renderStudentTodos(classes);
}

let studentTodoRequest = 0;
async function renderStudentTodos(classes) {
  const request = ++studentTodoRequest, box = $('student-todos');
  if (!classes.length) { box.innerHTML = '<p class="semester-empty">加入班级后，作业会显示在这里。</p>'; return; }
  box.innerHTML = '<p class="semester-empty">正在加载作业…</p>';
  const results = await Promise.allSettled(classes.map(async item => {
    const response = await fetch('/api/classes/' + encodeURIComponent(item.id) + '/exams', {cache:'no-store'});
    if (!response.ok) throw new Error('加载失败');
    const data = await response.json();
    return (data.exams || []).filter(exam => {
      const target = Number(exam.target_checkins) || 1;
      const done = exam.my_submission;
      return !done || (Number(done.checkins) || 1) < target;
    }).map(exam => ({exam, classroom:item}));
  }));
  if (request !== studentTodoRequest) return;
  const tasks = results.filter(result => result.status === 'fulfilled').flatMap(result => result.value).sort((a,b) => (a.exam.due_at || Infinity) - (b.exam.due_at || Infinity));
  const failed = results.some(result => result.status === 'rejected');
  box.innerHTML = tasks.slice(0, 2).map(({exam, classroom}) => `<button class="semester-task" data-todo-class="${escapeHtml(classroom.id)}" type="button"><span><strong>${escapeHtml(exam.title)}</strong><small>${escapeHtml(classroom.name)}${exam.due_at ? (isOverdue(exam) ? ' · 已截止' : ' · 截止 ' + escapeHtml(dateTime(exam.due_at))) : ''}</small></span><b aria-hidden="true">↗</b></button>`).join('') + (failed ? '<p class="semester-empty">部分作业暂时无法加载。</p>' : tasks.length ? '' : '<p class="semester-empty">暂无未完成作业，继续保持。</p>');
}

let coachTodoRequest = 0;
async function renderCoachTodos(classes) {
  const request = ++coachTodoRequest, box = $('coach-todos');
  if (!classes.length) { box.innerHTML = '<p class="semester-empty">创建班级后，可在这里查看教学待办。</p>'; return; }
  box.innerHTML = '<p class="semester-empty">正在加载班级动态…</p>';
  const results = await Promise.allSettled(classes.map(async item => {
    const response = await fetch('/api/classes/' + encodeURIComponent(item.id) + '/dashboard', {cache:'no-store'});
    if (!response.ok) throw new Error('加载失败');
    return {classroom:item, data:await response.json()};
  }));
  if (request !== coachTodoRequest) return;
  const pending = results.filter(result => result.status === 'fulfilled' && Number(result.value.data.pending_notes_total) > 0).map(result => result.value);
  const failed = results.some(result => result.status === 'rejected');
  box.innerHTML = pending.slice(0,2).map(({classroom,data}) => `<button class="semester-task" data-todo-class="${escapeHtml(classroom.id)}" type="button"><span><strong>${escapeHtml(classroom.name)}</strong><small>${Number(data.pending_notes_total)} 条报告待批注</small></span><b aria-hidden="true">↗</b></button>`).join('') + (failed ? '<p class="semester-empty">部分班级动态暂时无法加载。</p>' : pending.length ? '' : '<p class="semester-empty">暂无待批注报告，可随时发布新任务。</p>');
}

$('student-todos').addEventListener('click', event => { const button = event.target.closest('[data-todo-class]'); if (button) openStudentClass(button.dataset.todoClass); });
$('coach-todos').addEventListener('click', event => { const button = event.target.closest('[data-todo-class]'); if (button) openClassPage(button.dataset.todoClass); });
$('coach-publish').addEventListener('click', () => {
  const classes = state.coachClasses || [];
  $('publish-class-list').innerHTML = classes.length ? classes.map(item => `<button class="publish-class-option" data-publish-class="${escapeHtml(item.id)}" type="button"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.term || '学期未填写')} →</span></button>`).join('') : '<p class="small muted">当前学期没有班级，请先创建班级或切换学期。</p>';
  $('publish-class-dialog').showModal();
});
$('publish-class-close').addEventListener('click', () => $('publish-class-dialog').close());
$('publish-class-list').addEventListener('click', async event => {
  const button = event.target.closest('[data-publish-class]');
  if (!button) return;
  $('publish-class-dialog').close();
  await openClassPage(button.dataset.publishClass);
  $('work-new').click();
});

async function showStudentHome() {
  text('student-greeting', `你好，${state.user}`);
  $('student-classes').innerHTML = '<p class="student-empty">正在加载班级…</p>';
  text('class-message', '');
  showPage('student-home');
  await loadClasses();
  if (state.user && $('class-message').textContent && !state.classes.length) {
    $('student-classes').innerHTML = '<p class="student-empty">班级加载失败，请通过管理班级重试。</p>';
  }
}

async function openStudentClass(id) {
  if (!$('classes-dialog').open) $('classes-dialog').showModal();
  await showClass(id);
}

$('student-term').addEventListener('change', renderStudentHomeClasses);
$('student-manage-classes').addEventListener('click', () => $('classes-open').click());
$('student-classes').addEventListener('click', event => {
  const button = event.target.closest('[data-student-class]');
  if (button) openStudentClass(button.dataset.studentClass);
});
$('student-upload-back').addEventListener('click', showStudentHome);
$('coach-term').addEventListener('change', renderCoachHome);

document.querySelector('.student-services').addEventListener('click', event => {
  const action = event.target.closest('[data-student-action]')?.dataset.studentAction;
  if (!action) return;
  if (action === 'work') {
    const selectedTerm = $('student-term').value;
    const classes = selectedTerm ? state.classes.filter(item => item.term === selectedTerm) : state.classes;
    if (classes.length === 1) openStudentClass(classes[0].id);
    else $('classes-open').click();
  } else if (action === 'evaluation' || action === 'attendance') {
    $('process-eval-open').click();
    if (action === 'attendance') {
      const details = $('pe-leave-form').closest('details');
      details.open = true;
      details.scrollIntoView({block: 'start'});
    }
  } else if (action === 'history') {
    $('history-open').click();
  } else {
    if (action === 'fitness' && !window.CampusMultiSport.catalog.some(sport => sport.id === 'fitness_test')) {
      text('student-home-status', '体测项目暂未开放，请稍后再试。');
      return;
    }
    text('student-home-status', '');
    returnToUpload();
    const sport = action === 'fitness' ? 'fitness_test' : 'basketball';
    document.querySelector(`[data-sport-pick="${sport}"]`)?.click();
  }
});
