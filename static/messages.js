(() => {
  const dialog = $('messages-dialog');
  let conversations = [], contacts = [], activeId = null, generation = 0, sending = false;
  const request = async (url, options) => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(response.status === 403 ? '当前环境暂不支持发送消息。' : '消息服务暂未连接，请稍后重试。');
    return response.json();
  };
  function renderList() {
    $('conversation-list').innerHTML = conversations.length ? conversations.map(item => `<button type="button" class="conversation-option${item.id === activeId ? ' is-active' : ''}" data-conversation="${escapeHtml(item.id)}"><strong>${escapeHtml(item.title)}</strong><small>${item.type === 'group' ? '班级群聊' : '一对一'}${item.last_message ? ' · ' + escapeHtml(item.last_message) : ''}</small></button>`).join('') : '<p class="messages-empty">暂无会话，点击新建开始交流。</p>';
  }
  async function loadMessages(id) {
    const version = ++generation;
    activeId = id;
    const conversation = conversations.find(item => item.id === id);
    if (!conversation) return;
    renderList();
    $('conversation-heading').textContent = conversation.title;
    $('conversation-messages').innerHTML = '<p class="messages-empty">正在加载消息…</p>';
    $('message-input').disabled = true;
    $('message-send').disabled = true;
    $('messages-status').textContent = '';
    try {
      const data = await request('/api/messages/conversations/' + encodeURIComponent(id) + '/messages', {cache:'no-store'});
      if (version !== generation || activeId !== id) return;
      $('conversation-messages').innerHTML = (data.messages || []).map(item => `<div class="message-row${item.is_mine ? ' is-mine' : ''}"><small>${escapeHtml(item.sender_name)}${item.created_at ? ' · ' + escapeHtml(item.created_at) : ''}</small><div class="message-bubble">${escapeHtml(item.content)}</div></div>`).join('') || '<p class="messages-empty">还没有消息，来说点什么吧。</p>';
      $('conversation-messages').scrollTop = $('conversation-messages').scrollHeight;
      $('message-input').disabled = false;
      $('message-send').disabled = false;
      if (document.querySelector('.demo-notice')) $('messages-status').textContent = '演示消息仅供预览，暂不能发送。';
    } catch (error) {
      if (version !== generation) return;
      $('conversation-messages').innerHTML = '<p class="messages-empty">消息加载失败。</p>';
      $('messages-status').textContent = error.message;
    }
  }
  async function loadConversations() {
    const version = ++generation;
    $('conversation-list').innerHTML = '<p class="messages-empty">正在加载会话…</p>';
    $('messages-status').textContent = '';
    try {
      const data = await request('/api/messages/conversations', {cache:'no-store'});
      if (version !== generation) return;
      conversations = data.conversations || [];
      if (activeId && conversations.some(item => item.id === activeId)) await loadMessages(activeId);
      else { activeId = null; renderList(); }
    } catch (error) {
      if (version !== generation) return;
      conversations = []; activeId = null;
      $('conversation-list').innerHTML = '<p class="messages-empty">消息服务尚未接入。</p>';
      $('messages-status').textContent = error.message;
      $('message-input').disabled = true; $('message-send').disabled = true;
    }
  }
  function updateContacts() {
    const classroom = contacts.find(item => item.class_id === $('conversation-class').value);
    const members = classroom?.members || [];
    $('conversation-user').innerHTML = members.length ? members.map(item => `<option value="${escapeHtml(item.user_id)}">${escapeHtml(item.name)}</option>`).join('') : '<option value="">暂无联系人</option>';
    $('conversation-user-label').hidden = $('conversation-type').value === 'group';
  }
  document.querySelectorAll('.chat-open').forEach(button => button.addEventListener('click', () => { dialog.showModal(); loadConversations(); }));
  $('messages-close').addEventListener('click', () => { generation++; dialog.close(); });
  $('messages-refresh').addEventListener('click', loadConversations);
  $('conversation-list').addEventListener('click', event => { const item = event.target.closest('[data-conversation]'); if (item) loadMessages(item.dataset.conversation); });
  $('messages-new').addEventListener('click', async () => {
    $('conversation-create').hidden = false;
    $('conversation-create-status').textContent = '正在加载联系人…';
    try {
      const data = await request('/api/messages/contacts', {cache:'no-store'});
      contacts = data.classes || [];
      $('conversation-class').innerHTML = contacts.length ? contacts.map(item => `<option value="${escapeHtml(item.class_id)}">${escapeHtml(item.class_name)}</option>`).join('') : '<option value="">暂无班级</option>';
      updateContacts();
      $('conversation-create-status').textContent = '';
    } catch (error) { $('conversation-create-status').textContent = error.message; }
  });
  $('conversation-create-cancel').addEventListener('click', () => { $('conversation-create').hidden = true; });
  $('conversation-type').addEventListener('change', updateContacts);
  $('conversation-class').addEventListener('change', updateContacts);
  $('conversation-create').addEventListener('submit', async event => {
    event.preventDefault();
    const type = $('conversation-type').value, classId = $('conversation-class').value, userId = $('conversation-user').value;
    if (!classId || (type === 'direct' && !userId)) { $('conversation-create-status').textContent = '请选择班级和联系人。'; return; }
    try {
      const data = await request('/api/messages/conversations', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({type, class_id:classId, user_id:type === 'direct' ? userId : null})});
      $('conversation-create').hidden = true; activeId = data.conversation.id;
      await loadConversations();
    } catch (error) { $('conversation-create-status').textContent = error.message; }
  });
  $('messages-form').addEventListener('submit', async event => {
    event.preventDefault();
    const content = $('message-input').value.trim(), id = activeId;
    if (!id || !content || sending) return;
    sending = true; $('message-send').disabled = true; $('messages-status').textContent = '';
    try {
      await request('/api/messages/conversations/' + encodeURIComponent(id) + '/messages', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({content})});
      $('message-input').value = '';
      await loadMessages(id);
    } catch (error) { $('messages-status').textContent = error.message; }
    finally { sending = false; if (activeId === id && !$('message-input').disabled) $('message-send').disabled = false; }
  });
})();
