function renderStudentHomeClasses() {
  const select = $('student-term');
  const selected = select.value;
  const terms = [...new Set(state.classes.map(item => item.term).filter(Boolean))].sort().reverse();
  select.innerHTML = '<option value="">全部学期</option>' + terms.map(term => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
  select.value = terms.includes(selected) ? selected : '';
  const classes = select.value ? state.classes.filter(item => item.term === select.value) : state.classes;
  $('student-classes').innerHTML = classes.length ? classes.map(item => `<div class="student-class-row"><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.term || '学期未填写')}${item.schedule_label ? ' · ' + escapeHtml(item.schedule_label) : ''}</span></div><button type="button" class="student-link" data-student-class="${escapeHtml(item.id)}">查看班级 <span aria-hidden="true">→</span></button></div>`).join('') : '<p class="student-empty">还没有班级，加入班级后就能查看作业与成绩。</p>';
}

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
