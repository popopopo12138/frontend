/* Multi-Sport Selector, Optical Viewfinder Moment, Dynamic Report Curves,
 * and Process Evaluation Controller.
 * Unslop craft pass: quiet chrome + per-sport interactive pose viewfinder moment.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const FALLBACK_SPORTS = [
    {
      id: 'basketball', name: '篮球', tagline: '投篮动作量化复核与模板对照',
      actions: [
        { id: 'shooting', name: '投篮（站姿）', short_name: '站姿投篮', available: true, supports_hand: true, hand_label: '投篮手',
          summary: '从屈膝准备到出手跟随，核对肘、膝、大臂仰角、躯干稳定与发力顺序',
          tips: ['固定侧面机位，让投篮手臂朝向镜头，角度读数最接近真实', '头、举起的手腕与双脚完整入镜，画面中尽量只留一名练习者', '建议拍 5–12 秒单次完整投篮，包含准备与出手跟随'] },
        { id: 'wheelchair_shooting', name: '无障碍 · 轮椅投篮', short_name: '轮椅投篮', available: false, is_accessibility_branch: true, hidden_from_hero: true,
          summary: '篮球项目下的无障碍专项分支，目前正在结合专项样本持续校准',
          tips: ['固定侧面机位，让头、双手、上肢、躯干和轮椅主要轮廓清晰入镜', '当前轮椅坐姿评分模型正在标定中'] },
      ],
    },
    {
      id: 'football', name: '足球', tagline: '颠球计数、双脚均衡与控球姿态',
      actions: [{ id: 'juggling', name: '颠球', short_name: '颠球', available: true, supports_hand: false,
        summary: '识别连续颠球次数、触球节奏稳定度、左右脚均衡与支撑腿缓冲姿态',
        tips: ['侧前方或正面固定机位，保留全身及地面以上 2 米弹球空间', '录制 8–30 秒连续颠球，避免背景多人同时踢球干扰', '穿与场地反差明显的球鞋或球袜，有助于提升脚部与足球识别'] }],
    },
    {
      id: 'volleyball', name: '排球', tagline: '正面垫球动作规范与连续垫球计数',
      actions: [{ id: 'passing', name: '垫球 / 连续颠球', short_name: '垫球颠球', available: true, supports_hand: false,
        summary: '同步评测连续垫球次数、节奏稳定度，以及双臂伸直夹紧、击球面角度与下肢蹬地伴送',
        tips: ['侧前方 45° 固定机位最佳，同时看清双臂伸直夹紧与膝关节蹬伸', '留出头顶上方 1.5–2 米空间，让排球起落尽量留在画面内', '录制 8–30 秒连续自垫（颠球）或垫球练习'] }],
    },
    {
      id: 'badminton', name: '羽毛球', tagline: '高远球发球引拍、转体发力与挥拍轨迹',
      actions: [{ id: 'high_clear_serve', name: '高远球发球', short_name: '高远球发球', available: true, supports_hand: true, hand_label: '持拍手',
        summary: '核对侧身准备、引拍转体幅度、击球瞬时肘臂伸展、鞭打速度与随挥高度',
        tips: ['固定在持拍手一侧或侧前方 45° 拍摄，保留引拍到随挥收拍全程', '留出头顶与前后挥拍空间，全身入镜，单次发球录制 4–10 秒', '报告以人体骨骼发力链与挥拍姿态为核心复核依据'] }],
    },
    {
      id: 'table_tennis', name: '乒乓球', tagline: '正反手攻球前臂快收、重心转换与连击节奏',
      actions: [{ id: 'forehand_backhand_drive', name: '正反手攻球', short_name: '正反手攻球', available: true, supports_hand: true, hand_label: '持拍手',
        summary: '自动区分正手与反手攻球计数，评估前臂快收幅度、半蹲前倾站姿与多拍连击节奏',
        tips: ['从球台斜前方 45° 固定机位拍摄，清晰呈现收前臂与转腰过程', '尽量让膝关节入镜，避免被球台完全遮挡下肢', '可录制单侧多拍攻球，或连续正反手摆速切换 6–25 秒'] }],
    },
    {
      id: 'tennis', name: '网球', tagline: '正手攻球转体引拍、击球半径与随挥过肩',
      actions: [{ id: 'forehand_drive', name: '正手攻球', short_name: '正手攻球', available: true, supports_hand: true, hand_label: '持拍手',
        summary: '评测侧身整体转体（Unit Turn）、屈膝蓄力、击球点手臂半径、发力顺序与过肩随挥',
        tips: ['固定在持拍手侧面或底线斜前方，完整保留引拍、击球与过肩随挥', '全身与左右引拍空间均需入框，单次完整击球建议 4–10 秒', '系统自动定位主击球帧并校验下肢带动上肢的发力先后'] }],
    },
    {
      id: 'wushu', name: '武术', tagline: '武术套路动作幅展、身法中正与模板比对',
      actions: [{ id: 'taolu', name: '套路练习', short_name: '套路练习', available: true, supports_hand: false,
        summary: '支持与教师示范模板 DTW 时序比对，评估武术套路动作舒展、身法中正与连贯度',
        tips: ['正面或侧前方固定机位，留出步法移动空间，确保头脚完整入镜', '单段套路组合建议录制 8–45 秒，包含起势与收势', '起势与收势保持清晰定格，便于准确切分套路段落'] }],
    },
    {
      id: 'yoga', name: '瑜伽', tagline: '瑜伽体式延展度、核心稳定与保持平稳度',
      actions: [{ id: 'poses', name: '体式套路', short_name: '体式套路', available: true, supports_hand: false,
        summary: '评估瑜伽体式序列的关节延展度、核心中轴稳定控制与体式保持平稳度',
        tips: ['将瑜伽垫横向置于画面中央，固定侧面或斜侧面机位拍摄', '每个目标体式末端保持 2–3 秒平稳呼吸', '确保头顶上方伸展空间与双脚完整入镜'] }],
    },
    {
      id: 'aerobics', name: '操舞', tagline: '健美操与校队操舞成套练习及课后打卡',
      actions: [{ id: 'dance', name: '成套练习', short_name: '成套练习', available: true, supports_hand: false,
        summary: '面向公体操舞课与校队课后打卡，评估动作幅度、核心控制、流畅度与示范同步度',
        tips: ['正面固定机位，人物居中且左右留出充分伸展与步伐移动空间', '支持按学期作业目标次数逐次视频打卡提交', '单段成套组合建议录制 8–45 秒'] }],
    },
    {
      id: 'fitness_test', name: '体测', tagline: '国家学生体质健康标准非跑类项目 AI 计数、判犯规与读数采集',
      actions: [
        { id: 'pull_up', name: '引体向上', short_name: '引体向上', available: true, supports_hand: false,
          summary: '识别有效引体向上次数，核验下巴过杠高度、下放双臂伸直与躯干抗摆浪借力',
          tips: ['正面或斜前方固定机位，确保单杠手腕、头部与悬垂双脚完整入镜', '每次拉起需下巴明显过杠、下放时双臂充分伸直，避免大幅摆腿借力', '支持 10–60 秒连续测试录制，自动区分有效次数与未达标动作'] },
        { id: 'sit_up', name: '一分钟仰卧起坐', short_name: '仰卧起坐', available: true, supports_hand: false,
          summary: '侧面追踪起坐周期，统计有效次数，核验双肘触膝到位、双肩回垫与臀部贴垫防借力',
          tips: ['采用正侧面固定机位，完整拍到头部、双肩、髋部、屈膝与双脚', '每次坐起双肘需触及或超过双膝，躺下时双肩充分回落至垫面', '建议录制 15–60 秒连续测试，自动折算每分钟节奏与有效计数'] },
        { id: 'standing_long_jump', name: '立定跳远', short_name: '立定跳远', available: true, supports_hand: false,
          summary: '三关键帧机制（起跳/腾空/落地）核查单脚起跳、踩线与落地回退犯规，支持刻度垫辅助换算成绩',
          tips: ['正侧面固定机位，横向完整拍入带刻度的标准跳远垫（起跳线至落地区）', '双脚平行站立起跳，落地后向前走出垫子，切勿向后退步或后坐撑地', '单次试跳录制 4–10 秒即可，系统自动定位起跳、腾空、落地三关键帧'] },
        { id: 'sit_and_reach', name: '坐位体前屈', short_name: '坐位体前屈', available: true, supports_hand: false,
          summary: '侧面核查双膝是否全程伸直（防屈膝犯规）、匀速推进（防猛推）与指尖超脚尖延展距离',
          tips: ['固定正侧面机位，穿着修身运动裤，清晰呈现双腿膝盖与双手推进游标', '双腿伸直平贴垫面，双手并拢匀速向前推动，到达最远处停顿 1–2 秒', '单次测试录制 5–15 秒，系统自动核验膝盖是否弯曲与推进平稳度'] },
        { id: 'vital_capacity', name: '肺活量（镜头读数）', short_name: '肺活量', available: true, supports_hand: false,
          summary: '全程锁定单人画面防中途换人，吹气完成后将仪器屏幕对准镜头停顿 2 秒，自动识别 LCD/LED 读数（mL）',
          tips: ['正面固定机位，确保测试者人脸与上半身全程留在画面中央有效区域内', '深吸气后匀速吹完，不要离开镜头，直接将仪器屏幕正对镜头停顿 2 秒', '屏幕保持清晰无强烈反光，系统自动识别四位数值并截取核验帧留存'] },
      ],
    },
  ];

  // Per-sport key reference metrics (shown cleanly on the right guidance card)
  const SPORT_METRICS = {
    basketball: [{ label: '出手肘角', val: '140–165°' }, { label: '大臂仰角', val: '78–95°' }, { label: '躯干倾斜', val: '≤ 6°' }],
    football: [{ label: '目标连颠', val: '≥ 8 次' }, { label: '双脚均衡', val: '≥ 65%' }, { label: '支撑膝角', val: '138–168°' }],
    volleyball: [{ label: '双臂伸直', val: '≥ 158°' }, { label: '目标连垫', val: '≥ 8 次' }, { label: '蹬地伸膝', val: '≥ 14°' }],
    badminton: [{ label: '击球肘角', val: '142–174°' }, { label: '转体幅度', val: '≥ 22%' }, { label: '随挥高度', val: '≥ 0.30' }],
    table_tennis: [{ label: '前臂收拍', val: '22–68°' }, { label: '前倾迎前', val: '10–32°' }, { label: '半蹲膝角', val: '122–158°' }],
    tennis: [{ label: '侧身转体', val: '≥ 26%' }, { label: '击球肘角', val: '128–168°' }, { label: '蓄力膝角', val: '112–148°' }],
    wushu: [{ label: '模板对齐', val: 'DTW 时序' }, { label: '动作幅展', val: '≥ 65°' }, { label: '身法中正', val: '≤ 18°' }],
    yoga: [{ label: '保持平稳', val: '≤ 3.5°' }, { label: '关节延展', val: '≥ 35°' }, { label: '中轴控制', val: '≤ 18°' }],
    aerobics: [{ label: '模板同步', val: 'DTW 时序' }, { label: '动作舒展', val: '≥ 65°' }, { label: '连贯流畅', val: '≤ 5.5°' }],
    'fitness_test:pull_up': [{ label: '过杠判定', val: '下巴过杠' }, { label: '下放肘角', val: '≥ 160°' }, { label: '防借力', val: '禁摆浪' }],
    'fitness_test:sit_up': [{ label: '有效判定', val: '肘触双膝' }, { label: '双肩回垫', val: '≥ 120°' }, { label: '计时上限', val: '≤ 60 秒' }],
    'fitness_test:standing_long_jump': [{ label: '三关键帧', val: '起/腾/落' }, { label: '刻度标定', val: '±1–2 cm' }, { label: '犯规核查', val: '单脚/回退' }],
    'fitness_test:sit_and_reach': [{ label: '双膝伸直', val: '≥ 165°' }, { label: '匀速推进', val: '禁猛推' }, { label: '末端定格', val: '1–2 秒' }],
    'fitness_test:vital_capacity': [{ label: '单人锁定', val: '全程在框' }, { label: '自动识数', val: '7段LCD/LED' }, { label: '展示停顿', val: '正对 2 秒' }],
  };

  const ms = (window.CampusMultiSport = {
    catalog: FALLBACK_SPORTS,
    sportId: 'basketball',
    actionId: 'shooting',
  });

  function byId(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function getSelected() {
    const sport = ms.catalog.find(s => s.id === ms.sportId) || ms.catalog[0];
    const action = (sport.actions || []).find(a => a.id === ms.actionId) || sport.actions[0];
    return { sport, action };
  }

  const SPORT_GUIDES = {
    basketball: {
      btnText: '查看篮球投篮取景示意图 →',
      title: '篮球 · 投篮拍摄与取景建议',
      camSub: '俯视 · 投篮手侧面 90°',
      frameSub: '举手与双脚都在框内',
      frameFoot: '只保留一名练习者',
      caption: '镜头大致齐腰至胸口；让投篮手臂一侧尽量朝向镜头，头顶举球与双脚完整入框',
      leftSvg: `
        <text x="91" y="62" font-size="10" fill="#62686d">投篮方向</text>
        <text x="48" y="177" font-size="10" fill="#62686d">相机</text>
        <circle cx="63" cy="85" r="10"/>
        <path d="M137 72V98M137 75H150V92H137"/>
        <path d="M63 101V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <path d="M81 85H124M118 80L124 85L118 90" stroke="#b64229"/>
        <rect x="51" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M75 147L84 143V157L75 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="242" cy="89" r="9"/>
        <path d="M242 99V130M242 105L222 92L216 64M242 105L263 90L269 58M242 130L231 160H224M242 130L254 160H261"/>`,
      steps: [
        ['固定侧面机位', '让投篮手臂一侧尽量朝向镜头，肘角与大臂仰角数值最接近真实；复拍保持同机位便于对比。'],
        ['全身与举球空间入框', '头顶举球最高点与双脚落地位置都要完整留在画面里，尽量只保留一名练习者。'],
        ['单次完整投篮（5–12 秒）', '完整拍到屈膝准备、举球发力、出手到跟随定格，无需剪得过短。'],
      ],
      foot: '系统基于单目二维视频估算关节角度与发力顺序，请结合原视频和授课教师指导综合复核。',
    },
    football: {
      btnText: '查看足球颠球取景示意图 →',
      title: '足球 · 颠球拍摄与取景建议',
      camSub: '俯视 · 侧前方 45°',
      frameSub: '全身 + 上方 2m 弹球区',
      frameFoot: '避免背景多人同时踢球',
      caption: '镜头齐腰，采用侧前方 45° 固定机位；留出脚背触球区与上方 2 米球体弹起空间',
      leftSvg: `
        <text x="86" y="60" font-size="10" fill="#62686d">45° 侧前方</text>
        <text x="18" y="177" font-size="10" fill="#62686d">相机</text>
        <circle cx="96" cy="82" r="10"/>
        <circle cx="96" cy="108" r="5" stroke="#b64229"/>
        <path d="M84 96L54 134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="24" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M48 147L57 143V157L48 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="236" cy="96" r="8"/>
        <path d="M236 105V134M236 112L218 122M236 112L254 122M236 134L226 164H219M236 134L254 142L264 132"/>
        <circle cx="268" cy="108" r="7" stroke="#b64229"/>
        <path d="M268 72V96M264 78L268 72L272 78" stroke="#b64229" stroke-dasharray="2 3"/>`,
      steps: [
        ['侧前方 45° 固定机位', '既能看清左右脚交替触球，也能看清支撑腿屈膝缓冲与躯干前倾。'],
        ['全身与 2 米弹球空间入框', '确保双脚落地与头顶上方足球弹起轨迹都在框内；穿与场地反差明显的鞋袜更利于识别。'],
        ['连续颠球录制（8–30 秒）', '建议连续录制一段稳定颠球，尽量避免背景中有其他同学同时踢球干扰计数。'],
      ],
      foot: '系统结合脚踝抬升周期与足球检测统计连颠次数及左右脚均衡度，请结合原视频复核。',
    },
    volleyball: {
      btnText: '查看排球垫球取景示意图 →',
      title: '排球 · 垫球拍摄与取景建议',
      camSub: '俯视 · 侧前方 45°',
      frameSub: '双臂平面 + 2m 抛球区',
      frameFoot: '同时看清肘角与下肢蹬伸',
      caption: '镜头齐腰至胸口，侧前方 45° 固定拍摄；完整拍清双臂伸直夹紧与上方 1.5–2 米排球轨迹',
      leftSvg: `
        <text x="86" y="60" font-size="10" fill="#62686d">兼顾肘角与膝角</text>
        <text x="18" y="177" font-size="10" fill="#62686d">相机</text>
        <circle cx="96" cy="84" r="10"/>
        <path d="M106 84H132" stroke="#565e64" stroke-dasharray="2 3"/>
        <circle cx="136" cy="84" r="5" stroke="#b64229"/>
        <path d="M85 96L55 134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="24" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M48 147L57 143V157L48 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="232" cy="100" r="8"/>
        <path d="M232 109L228 134M230 115L258 124M228 134L216 148L222 164M228 134L242 148L238 164"/>
        <circle cx="262" cy="86" r="7" stroke="#b64229"/>
        <path d="M262 60V76M258 66L262 60L266 66" stroke="#b64229" stroke-dasharray="2 3"/>`,
      steps: [
        ['侧前方 45° 固定机位', '侧面视角最容易评估双肘是否伸直夹紧、击球平面仰角以及下肢蹬地伴送。'],
        ['留出头顶 1.5–2 米空间', '保证自垫或对垫时排球上升与下落过程尽量完整留在取景框中。'],
        ['连续垫球录制（8–30 秒）', '支持连续自垫（颠球）与多球垫球练习，系统同步给出连续计数与动作规范分。'],
      ],
      foot: '系统同步评估连续垫球计数、节奏稳定性与正面双手垫球姿态，请结合原视频复核。',
    },
    badminton: {
      btnText: '查看羽毛球发球取景示意图 →',
      title: '羽毛球 · 高远球发球拍摄与取景建议',
      camSub: '俯视 · 持拍手一侧',
      frameSub: '后引拍与头顶随挥入框',
      frameFoot: '头顶与前后挥拍空间留足',
      caption: '镜头架在持拍手一侧（侧面或侧前方 45°）；完整拍到侧身引拍、击球到过肩随挥',
      leftSvg: `
        <text x="86" y="60" font-size="10" fill="#62686d">发球方向</text>
        <text x="48" y="177" font-size="10" fill="#62686d">相机</text>
        <circle cx="62" cy="86" r="10"/>
        <path d="M138 56V116" stroke="#565e64" stroke-dasharray="3 3"/>
        <path d="M78 86H126M120 81L126 86L120 91" stroke="#b64229"/>
        <path d="M62 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="50" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M74 147L83 143V157L74 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="240" cy="96" r="8"/>
        <path d="M240 105V134M240 111L218 124M240 111L260 88L268 62M240 134L226 164M240 134L256 164"/>
        <ellipse cx="272" cy="57" rx="5" ry="7" transform="rotate(20 272 57)" stroke="#b64229"/>`,
      steps: [
        ['持拍手一侧固定机位', '固定在持拍手侧面或侧前方 45°，完整呈现侧身准备、后引拍与转体发力链。'],
        ['留足前后与头顶空间', '全身入镜，头顶上方与身后引拍空间留足，避免挥拍顶端出框。'],
        ['单次完整发球（4–10 秒）', '羽毛球体积小、速度快，系统以人体骨骼转体与挥拍轨迹为核心评估依据。'],
      ],
      foot: '系统自动定位击球帧并评估引拍幅度、转体发力顺序与随挥完整性，请结合原视频复核。',
    },
    table_tennis: {
      btnText: '查看乒乓球攻球取景示意图 →',
      title: '乒乓球 · 正反手攻球拍摄与取景建议',
      camSub: '俯视 · 球台斜前方 45°',
      frameSub: '收前臂与台下膝角入框',
      frameFoot: '勿让球台完全遮挡下肢',
      caption: '机位放在球台斜前方 45°、略高于台面；清晰呈现前臂快收、腰髋转动与站姿膝角',
      leftSvg: `
        <text x="16" y="177" font-size="10" fill="#62686d">斜前方 45° 相机</text>
        <rect x="74" y="54" width="66" height="44" rx="2"/>
        <path d="M107 54V98" stroke="#565e64" stroke-dasharray="2 2"/>
        <circle cx="56" cy="76" r="9"/>
        <path d="M62 90L84 132" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="76" y="140" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M100 145L109 141V155L100 151" stroke="#b64229"/>`,
      rightSvg: `
        <path d="M188 134H296" stroke="#b64229" stroke-dasharray="3 3"/>
        <circle cx="242" cy="86" r="8"/>
        <path d="M242 95L240 124M241 102L220 116M241 102L262 114L274 98M240 124L226 144L224 164M240 124L256 144L258 164"/>
        <circle cx="278" cy="94" r="5" stroke="#b64229"/>`,
      steps: [
        ['球台斜前方 45° 机位', '避免纯正面被球台完全遮挡，斜前方 45° 能同时看清正反手收前臂与转腰。'],
        ['尽量保留台边以下膝关节', '适当后退半步，把半蹲站姿的膝关节和重心转换动作收入画面。'],
        ['连续多拍录制（6–25 秒）', '支持单侧连续攻球或正反手摆速切换，系统自动统计正/反手拍数与连击节奏。'],
      ],
      foot: '系统识别正反手挥拍周期、前臂快收幅度与半蹲重心转换，请结合原视频复核。',
    },
    tennis: {
      btnText: '查看网球正手取景示意图 →',
      title: '网球 · 正手攻球拍摄与取景建议',
      camSub: '俯视 · 底线斜前方 / 持拍侧',
      frameSub: '左右引拍与过肩随挥入框',
      frameFoot: '留足完整转体与随挥空间',
      caption: '机位固定在持拍手侧面或底线斜前方；完整拍到侧身引拍（Unit Turn）、击球与过肩随挥',
      leftSvg: `
        <text x="86" y="60" font-size="10" fill="#62686d">击球方向</text>
        <text x="48" y="177" font-size="10" fill="#62686d">相机</text>
        <path d="M36 52V118" stroke="#565e64" stroke-dasharray="3 3"/>
        <circle cx="64" cy="86" r="10"/>
        <path d="M80 86H132M126 81L132 86L126 91" stroke="#b64229"/>
        <path d="M64 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="52" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M76 147L85 143V157L76 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="242" cy="92" r="8"/>
        <path d="M242 101V130M242 108L222 96L212 80M242 108L264 106L278 88M242 130L224 162M242 130L262 162"/>
        <path d="M276 86C262 66 232 64 214 78" stroke="#b64229" stroke-dasharray="3 3"/>`,
      steps: [
        ['底线斜前方或持拍侧机位', '完整拍到侧身整体转体、屈膝蓄力、迎前击球与过肩随挥全过程。'],
        ['全身及左右引拍空间入框', '两侧留出至少一个臂展余量，防止引拍或随挥球拍出画。'],
        ['单次抽球或多球慢挥（4–10 秒）', '支持自抛、喂球或多球正手抽球，系统自动定位主击球帧。'],
      ],
      foot: '系统评估转体引拍、击球肘角、蹬转顺序与随挥高度，请结合原视频和教师指导复核。',
    },
    wushu: {
      btnText: '查看武术套路取景示意图 →',
      title: '武术 · 套路练习拍摄与取景建议',
      camSub: '俯视 · 正面或斜前方居中',
      frameSub: '头脚完整 + 左右步法余量',
      frameFoot: '起势与收势保持清晰定格',
      caption: '正面或斜前方固定机位，左右多留步法移动余量；确保头顶至双脚及四肢幅展完整入框',
      leftSvg: `
        <text x="36" y="60" font-size="10" fill="#62686d">← 步法移动范围 →</text>
        <text x="68" y="177" font-size="10" fill="#62686d">正面相机</text>
        <path d="M24 84H142" stroke="#565e64" stroke-dasharray="3 3"/>
        <circle cx="83" cy="84" r="10"/>
        <path d="M83 100V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="242" cy="96" r="8"/>
        <path d="M242 105V130M242 110L206 106M242 110L278 102M242 130L214 146L210 164M242 130L272 164"/>
        <path d="M196 164H288" stroke="#b64229" stroke-dasharray="2 3"/>`,
      steps: [
        ['正面或斜前方固定机位', '镜头居中架稳，左右留足弓步、马步及转身腾挪的移动空间。'],
        ['头脚与四肢幅展完整入框', '避免起跳、踢腿或亮掌时手脚出画，尽量保证背景简洁且画面中仅一名练习者。'],
        ['单段套路组合（8–45 秒）', '起势与收势保持 1–2 秒清晰定格；绑定教师示范模板后可按 DTW 时序逐段比对。'],
      ],
      foot: '系统支持动作舒展度、身法中正与教师示范模板 DTW 时序相似度评估，请结合原视频复核。',
    },
    yoga: {
      btnText: '查看瑜伽体式取景示意图 →',
      title: '瑜伽 · 体式套路拍摄与取景建议',
      camSub: '俯视 · 垫子横向正侧面',
      frameSub: '整张瑜伽垫与伸展入框',
      frameFoot: '每个目标体式保持 2–3 秒',
      caption: '将瑜伽垫横向置于画面中央，镜头放低至齐腰高度；确保头顶伸展与四肢支撑完整入框',
      leftSvg: `
        <text x="48" y="60" font-size="10" fill="#62686d">横向瑜伽垫</text>
        <text x="68" y="177" font-size="10" fill="#62686d">侧面相机</text>
        <rect x="28" y="72" width="110" height="24" rx="3"/>
        <circle cx="83" cy="84" r="7"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <rect x="194" y="156" width="96" height="8" rx="2" stroke="#b64229"/>
        <circle cx="242" cy="94" r="8"/>
        <path d="M242 103V128M242 108L212 96M242 108L272 96M242 128L222 156M242 128L264 156"/>`,
      steps: [
        ['瑜伽垫横向居中、侧面机位', '侧面或斜侧面机位能清晰评估脊柱中轴、四肢延展角度与体式对称性。'],
        ['镜头放低至齐腰高度', '确保整张瑜伽垫、头顶上方伸展空间与地面支撑手脚均完整入框。'],
        ['体式平稳切换（8–45 秒）', '保持均匀呼吸节奏，在每个目标体式末端稳定保持 2–3 秒以便系统准确采样。'],
      ],
      foot: '系统评估关节延展度、核心中轴稳定与体式保持平稳度，请结合原视频和教师指导复核。',
    },
    aerobics: {
      btnText: '查看操舞成套取景示意图 →',
      title: '操舞 · 成套练习拍摄与取景建议',
      camSub: '俯视 · 正面宽幅居中',
      frameSub: '人物居中 + 左右横移余量',
      frameFoot: '便于与教师示范模板对齐',
      caption: '正面固定宽幅机位，人物居中且左右各多留半个身位，避免横移、跳跃或伸展时出框',
      leftSvg: `
        <text x="34" y="60" font-size="10" fill="#62686d">← 左右横移与伸展 →</text>
        <text x="68" y="177" font-size="10" fill="#62686d">正面相机</text>
        <rect x="26" y="70" width="114" height="28" rx="3" stroke-dasharray="3 3"/>
        <circle cx="83" cy="84" r="9"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="242" cy="88" r="8"/>
        <path d="M242 97V128M242 104L210 78M242 104L274 78M242 128L222 162M242 128L262 162"/>
        <path d="M196 162H288" stroke="#b64229" stroke-dasharray="2 3"/>`,
      steps: [
        ['正面宽幅固定机位', '人物居中正对镜头，确保上肢定位角度、步伐弹性与核心姿态完整可见。'],
        ['左右与头顶留足空间', '左右两侧各预留半个以上身位，跳跃与双臂完全打开时不裁切手脚。'],
        ['单段成套打卡（8–45 秒）', '支持与教师上传的操舞示范模板进行 DTW 时序比对，适合公体课与校队课后打卡。'],
      ],
      foot: '系统评估动作幅展、核心稳定、节奏流畅度与示范模板同步度，请结合原视频复核。',
    },
    'fitness_test:pull_up': {
      btnText: '查看引体向上取景示意图 →',
      title: '体测 · 引体向上拍摄与取景建议',
      camSub: '俯视 · 正面或斜前方 30°',
      frameSub: '单杠手腕至双脚完整入框',
      frameFoot: '下巴明显过杠 · 下放伸直',
      caption: '正面或斜前方固定机位，避免严重仰拍；确保单杠、头部与悬垂双脚完整入框',
      leftSvg: `
        <text x="56" y="60" font-size="10" fill="#62686d">单杠位置</text>
        <text x="68" y="177" font-size="10" fill="#62686d">正面相机</text>
        <path d="M36 80H130" stroke="#565e64" stroke-width="2.2"/>
        <circle cx="83" cy="88" r="9"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <path d="M196 64H288" stroke="#b64229" stroke-width="2"/>
        <circle cx="242" cy="78" r="8"/>
        <path d="M242 87V126M242 94L218 82L218 64M242 94L266 82L266 64M242 126L234 162M242 126L250 162"/>`,
      steps: [
        ['正面或斜前方 30° 机位', '镜头高度尽量与胸部齐平，避免极低角度仰拍导致下巴过杠判定偏移。'],
        ['单杠至双脚完整入框', '同时拍清手腕握杠线、头部过杠高度与双腿是否摆浪借力。'],
        ['拉起过杠、下放打直', '每次拉至下巴明显超过横杠，回落时双臂伸直（≥160°）再进行下一次。'],
      ],
      foot: '系统自动区分有效次数与未过杠/半程动作，并监测躯干摆浪借力。',
    },
    'fitness_test:sit_up': {
      btnText: '查看仰卧起坐取景示意图 →',
      title: '体测 · 一分钟仰卧起坐拍摄与取景建议',
      camSub: '俯视 · 垫子正侧面 90°',
      frameSub: '头肩髋膝双脚完整入框',
      frameFoot: '坐起双肘触膝 · 躺平肩贴垫',
      caption: '将测试垫横向居中，采用正侧面固定机位；完整拍入头部、双肩、肘膝与双脚',
      leftSvg: `
        <text x="52" y="60" font-size="10" fill="#62686d">横向测试垫</text>
        <text x="68" y="177" font-size="10" fill="#62686d">侧面相机</text>
        <rect x="28" y="72" width="110" height="24" rx="3"/>
        <circle cx="52" cy="84" r="7"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <path d="M194 156H290" stroke="#b64229"/>
        <circle cx="232" cy="108" r="8"/>
        <path d="M232 117L222 150L256 122L278 154M232 124L252 120"/>`,
      steps: [
        ['正侧面 90° 固定机位', '侧面视角最清晰呈现双肘是否触及双膝，以及双肩是否回落贴垫。'],
        ['压脚同伴勿遮挡膝部', '如有同伴协助压脚，请尽量站在远端或低身，不要挡住膝关节与肘部。'],
        ['支持完整 60 秒连续计数', '自动统计有效次数、不达标半程次数并折算每分钟频率。'],
      ],
      foot: '系统按「双肩回垫 → 双肘触膝 → 回垫」完整周期计数，并监测抬臀借力。',
    },
    'fitness_test:standing_long_jump': {
      btnText: '查看立定跳远取景示意图 →',
      title: '体测 · 立定跳远拍摄与取景建议',
      camSub: '俯视 · 刻度垫正侧面',
      frameSub: '完整拍入起跳线至落地区',
      frameFoot: '落地后向前走出 · 禁向后退',
      caption: '正侧面固定机位，完整拍入标准刻度跳远垫（起跳线至 3 米落地区），自动捕捉起跳/腾空/落地三关键帧',
      leftSvg: `
        <text x="42" y="60" font-size="10" fill="#62686d">标准刻度垫 → 跳跃方向</text>
        <text x="68" y="177" font-size="10" fill="#62686d">侧面相机</text>
        <rect x="20" y="72" width="126" height="24" rx="2"/>
        <path d="M40 84H126M120 79L126 84L120 89" stroke="#b64229"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <rect x="190" y="152" width="104" height="10" rx="2" stroke="#b64229"/>
        <path d="M204 152C222 104 256 104 276 152" stroke="#b64229" stroke-dasharray="3 3"/>
        <circle cx="242" cy="84" r="7"/>
        <path d="M242 92L236 116L252 128M236 116L224 128M242 98L260 88"/>`,
      steps: [
        ['正侧面完整拍入刻度垫', '相机放在刻度垫中段正侧面，将起跳线与落地区刻度边缘都留在画面里，误差可压至 1–2 cm。'],
        ['双脚平行同步起跳', '三关键帧机制会自动核查起跳帧是否单脚起跳或垫步犯规。'],
        ['落地后向前走出垫子', '落地后切勿向后退步或向后坐撑地，系统按体测规则取最近接触点计成绩。'],
      ],
      foot: '系统自动定位起跳帧、腾空帧、落地帧，并结合刻度垫边缘自动标定换算厘米成绩。',
    },
    'fitness_test:sit_and_reach': {
      btnText: '查看坐位体前屈取景示意图 →',
      title: '体测 · 坐位体前屈拍摄与取景建议',
      camSub: '俯视 · 正侧面齐腰机位',
      frameSub: '双腿膝盖与双手推进全程',
      frameFoot: '双膝紧贴垫面 · 匀速前推',
      caption: '固定正侧面机位，穿着修身裤装，清晰呈现双膝是否全程伸直及双手匀速推进游标',
      leftSvg: `
        <text x="48" y="60" font-size="10" fill="#62686d">仪器与坐垫正侧面</text>
        <text x="68" y="177" font-size="10" fill="#62686d">侧面相机</text>
        <rect x="30" y="72" width="104" height="24" rx="2"/>
        <circle cx="54" cy="84" r="7"/>
        <path d="M83 102V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <path d="M194 154H290" stroke="#b64229"/>
        <rect x="268" y="132" width="18" height="22" stroke="#565e64"/>
        <circle cx="242" cy="116" r="7"/>
        <path d="M214 150L242 126L274 134M214 150H268"/>`,
      steps: [
        ['正侧面机位、着装利落', '穿修身运动裤便于清晰识别膝关节角度，避免宽松深色裤腿遮挡屈膝。'],
        ['双膝伸直紧贴垫面', '系统全程监测膝角（需 ≥165°），出现屈膝动作会立刻标红提示犯规风险。'],
        ['匀速平推、末端停顿 1–2 秒', '呼气匀速推进禁止突然猛推，到达最远处保持 1–2 秒便于核验。'],
      ],
      foot: '系统重点核验屈膝犯规、匀速推进与前屈延展趋势，毫米级国测读数以测试仪游标为准。',
    },
    'fitness_test:vital_capacity': {
      btnText: '查看肺活量镜头读数示意图 →',
      title: '体测 · 肺活量拍摄与屏幕读数建议',
      camSub: '俯视 · 正面单人锁定',
      frameSub: '全程人脸在框 + 屏幕展示',
      frameFoot: '吹完后正对镜头停顿 2 秒',
      caption: '正面固定机位，测试者全程留在框内；吹完气后立即将肺活量计屏幕正对镜头 20–40 cm 停顿 2 秒自动读数',
      leftSvg: `
        <text x="42" y="60" font-size="10" fill="#62686d">吹气 → 举屏展示(同一人)</text>
        <text x="68" y="177" font-size="10" fill="#62686d">正面相机</text>
        <circle cx="83" cy="78" r="10"/>
        <rect x="74" y="96" width="18" height="12" rx="1.5" stroke="#b64229"/>
        <path d="M83 112V134" stroke="#b64229" stroke-dasharray="3 4"/>
        <rect x="71" y="142" width="24" height="16" rx="1.5" stroke="#b64229"/><path d="M95 147L104 143V157L95 153" stroke="#b64229"/>`,
      rightSvg: `
        <circle cx="242" cy="84" r="12"/>
        <path d="M220 124C224 106 260 106 264 124"/>
        <rect x="210" y="128" width="64" height="32" rx="3" stroke="#b64229" stroke-width="1.8"/>
        <text x="220" y="149" font-size="13" fill="#b64229" font-weight="700">4250</text>`,
      steps: [
        ['全程保持同一人在框内', '从深吸气吹气到展示屏幕不要走出画面，系统会自动校验单人连续在框率与前后一致性。'],
        ['吹完将屏幕正对镜头 2 秒', '屏幕距离镜头约 20–40 厘米、保持水平且避开强光直射反光，方便自动识数。'],
        ['自动记录 + 关键帧留存', '系统多帧投票识别 4 位 7 段数码管数值（mL）并保存展示核验帧；严重反光时自动转人工核对。'],
      ],
      foot: '支持常见 4 位 7 段数码管 LCD/LED 肺活量计自动识数，同时留存清晰展示帧供教师一键复核。',
    },
  };

  function buildGuideSvg(guide) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" fill="none" role="img" aria-label="${esc(guide.title)}">`
      + `<g font-family="Arial,Microsoft YaHei,sans-serif" font-size="10" fill="#62686d">`
      + `<text x="10" y="17" fill="#202326">机位示意</text><text x="10" y="34">${esc(guide.camSub)}</text>`
      + `<text x="180" y="17" fill="#202326">安全取景框</text><text x="180" y="34">${esc(guide.frameSub)}</text>`
      + `<text x="180" y="192">${esc(guide.frameFoot)}</text>`
      + `</g>`
      + `<g stroke="#565e64" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">`
      + `<path d="M164 12V186" stroke="#dce0e3"/>`
      + guide.leftSvg
      + `<rect x="182" y="46" width="120" height="128" stroke="#b64229" stroke-dasharray="4 4"/>`
      + guide.rightSvg
      + `</g></svg>`;
  }

  function renderGuideDialogs(sport, action) {
    const key = action ? `${sport.id}:${action.id}` : sport.id;
    const guide = SPORT_GUIDES[key] || SPORT_GUIDES[sport.id] || SPORT_GUIDES.basketball;
    const svgHtml = buildGuideSvg(guide);
    const stepsHtml = guide.steps.map(([head, body]) =>
      `<li><strong>${esc(head)}</strong><p>${esc(body)}</p></li>`
    ).join('');

    const openBtn = byId('standing-tips-open');
    if (openBtn) openBtn.textContent = guide.btnText;
    const titleEl = byId('standing-tips-title');
    if (titleEl) titleEl.textContent = guide.title;
    const diagramEl = byId('standing-tips-diagram');
    if (diagramEl) diagramEl.innerHTML = svgHtml;
    const captionEl = byId('standing-tips-caption');
    if (captionEl) captionEl.textContent = guide.caption;
    const stepsEl = byId('standing-tips-steps');
    if (stepsEl) stepsEl.innerHTML = stepsHtml;
    const footEl = byId('standing-tips-foot');
    if (footEl) footEl.textContent = guide.foot;

    const mTitle = byId('mobile-tips-title');
    if (mTitle) mTitle.textContent = guide.title;
    const mDiag = byId('mobile-tips-diagram');
    if (mDiag) mDiag.innerHTML = svgHtml;
    const mCap = byId('mobile-tips-caption');
    if (mCap) mCap.textContent = guide.caption;
    const mSteps = byId('mobile-tips-steps');
    if (mSteps) mSteps.innerHTML = stepsHtml;
  }

  function renderSideGuidance(sport, action) {
    renderGuideDialogs(sport, action);
    const mKey = action ? `${sport.id}:${action.id}` : sport.id;
    const metrics = SPORT_METRICS[mKey] || SPORT_METRICS[sport.id] || SPORT_METRICS.basketball;
    const metricsBox = byId('vf-metrics');
    if (metricsBox) {
      metricsBox.innerHTML = metrics.map(m =>
        `<div class="metric-chip"><span>${esc(m.label)}</span><strong>${esc(m.val)}</strong></div>`
      ).join('');
    }
    const tipsBox = byId('dynamic-sport-tips');
    if (tipsBox) {
      const tips = action.tips || [];
      tipsBox.innerHTML = tips.length
        ? `<ol class="sport-tips-list">${tips.map((t, i) => `<li><span class="tip-num">0${i + 1}</span><span>${esc(t.replace(/。$/, ''))}</span></li>`).join('')}</ol>`
        : '';
    }
  }

  function syncAppStateForSport() {
    const { sport, action } = getSelected();
    if (typeof state !== 'undefined') {
      state.selectedSport = sport.id;
      state.selectedAction = action.id;
      if (sport.id !== 'basketball') {
        state.shootingMode = 'standing';
      } else if (action.id === 'wheelchair_shooting') {
        state.shootingMode = 'wheelchair';
      } else if (state.shootingMode === 'wheelchair') {
        state.shootingMode = 'standing';
      }
    }

    const titleEl = byId('upload-sport-heading');
    if (titleEl) titleEl.textContent = `${sport.name} · ${action.name}`;

    const introEl = byId('upload-sport-intro');
    if (introEl) introEl.textContent = (action.summary || sport.tagline || '').replace(/。$/, '');

    renderSideGuidance(sport, action);

    const fitCtrl = byId('fitness-standard-control');
    if (fitCtrl) fitCtrl.hidden = sport.id !== 'fitness_test';

    const handControl = byId('hand-control');
    const handLabel = handControl ? handControl.querySelector('label') : null;
    if (handLabel && action.hand_label) handLabel.textContent = action.hand_label;
    if (handControl && typeof state !== 'undefined') {
      handControl.hidden = !(state.file && action.supports_hand);
    }

    const accNote = byId('accessibility-branch-note');
    if (accNote) {
      if (action.is_accessibility_branch) {
        accNote.hidden = false;
        accNote.textContent = '无障碍 · 轮椅投篮归属于篮球项目子分支，正在结合专项样本持续校准，暂不开放自动评分';
      } else {
        accNote.hidden = true;
      }
    }

    const modeBtn = byId('change-mode');
    if (modeBtn && sport.id !== 'basketball') modeBtn.hidden = true;

    if (typeof updateAnalyzeEnabled === 'function') updateAnalyzeEnabled();
  }

  window.getCurrentSportAction = () => getSelected();

  function renderSportPicker() {
    const grid = byId('sport-grid');
    const subBar = byId('subaction-bar');
    if (!grid) return;

    grid.innerHTML = ms.catalog.filter(sport => sport.id !== 'aerobics' && sport.id !== 'fitness_test').map(sport => {
      const active = sport.id === ms.sportId;
      return `<button type="button" class="sport-card${active ? ' is-active' : ''}" data-sport-pick="${esc(sport.id)}" aria-pressed="${String(active)}">`
        + `<span class="sport-card-name">${esc(sport.name)}</span>`
        + `</button>`;
    }).join('');

    const fitnessButton = byId('fitness-pick');
    if (fitnessButton) {
      fitnessButton.hidden = !ms.catalog.some(sport => sport.id === 'fitness_test');
      fitnessButton.classList.toggle('is-active', ms.sportId === 'fitness_test');
      fitnessButton.setAttribute('aria-pressed', String(ms.sportId === 'fitness_test'));
    }

    const { sport, action } = getSelected();
    if (subBar) {
      const actions = sport.actions || [];
      if (actions.length) {
        subBar.hidden = false;
        const label = sport.id === 'basketball' ? '分支' : (sport.id === 'fitness_test' ? '体测项目' : '动作');
        subBar.innerHTML = `<span class="subaction-label">${label}</span>` + actions.map(a => {
          const isActive = a.id === action.id;
          const accCls = a.is_accessibility_branch ? ' is-accessibility' : '';
          return `<button type="button" class="subaction-btn${isActive ? ' is-active' : ''}${accCls}" data-action-pick="${esc(a.id)}">${esc(a.short_name || a.name)}${a.available === false ? '（标定中）' : ''}</button>`;
        }).join('');
      } else {
        subBar.hidden = true;
        subBar.innerHTML = '';
      }
    }
    syncAppStateForSport();
  }

  async function loadSportsCatalog() {
    if (typeof window.fetch !== 'function') return;
    try {
      const res = await fetch('/api/sports', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.sports) && data.sports.length) {
        ms.catalog = data.sports;
        renderSportPicker();
        populateSportSelects();
      }
    } catch { /* fallback already rendered */ }
  }

  function populateSportSelects() {
    const opts = ms.catalog.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    ['new-class-sport', 'work-sport', 'pe-workout-sport'].forEach(id => {
      const el = byId(id);
      if (el) {
        const selected = el.value;
        el.innerHTML = opts;
        if (selected && Array.from(el.options).some(option => option.value === selected)) el.value = selected;
      }
    });
  }

  document.addEventListener('click', event => {
    const dropCard = event.target.closest && event.target.closest('#upload-drop-card');
    if (dropCard) {
      byId('file-input')?.click();
      return;
    }
    const sportBtn = event.target.closest && event.target.closest('[data-sport-pick]');
    if (sportBtn) {
      const sid = sportBtn.dataset.sportPick;
      const sport = ms.catalog.find(s => s.id === sid);
      if (!sport) return;
      ms.sportId = sid;
      const primary = (sport.actions || []).find(a => a.available !== false) || sport.actions[0];
      ms.actionId = primary.id;
      renderSportPicker();
      return;
    }
    const actBtn = event.target.closest && event.target.closest('[data-action-pick]');
    if (actBtn) {
      ms.actionId = actBtn.dataset.actionPick;
      renderSportPicker();
    }
  });

  // Render dynamic multi-sport badges, rep summary, and curve tabs on Report Page
  window.applyMultiSportReportUI = function (report) {
    if (!report) return;
    const sportId = report.sport || 'basketball';
    const sportLabel = report.sport_label || '篮球';
    const actionLabel = report.action_label || '投篮（站姿）';

    const badge = byId('report-sport-badge');
    if (badge) {
      badge.textContent = `${sportLabel} · ${actionLabel}`;
      badge.hidden = false;
    }

    const repCard = byId('rep-summary-card');
    if (repCard) {
      const rep = report.rep_summary;
      if (rep && typeof rep.count === 'number') {
        const parts = [];
        if (rep.breakdown) {
          if (rep.breakdown.left_foot != null || rep.breakdown.right_foot != null) {
            parts.push(`左脚 ${rep.breakdown.left_foot || 0} 次 · 右脚 ${rep.breakdown.right_foot || 0} 次`);
          }
          if (rep.breakdown.forehand != null || rep.breakdown.backhand != null) {
            parts.push(`正手 ${rep.breakdown.forehand || 0} 拍 · 反手 ${rep.breakdown.backhand || 0} 拍`);
          }
          if (rep.breakdown.valid != null) {
            const jmp = rep.breakdown.jump_assisted ? ` · 跳拉/借力剔除 ${rep.breakdown.jump_assisted} 次` : '';
            parts.push(`有效 ${rep.breakdown.valid} 次 · 不完整 ${rep.breakdown.incomplete || 0} 次${jmp}`);
          }
        }
        repCard.hidden = false;
        repCard.innerHTML = `<div class="rep-summary-main"><span class="small muted">${esc(rep.label || '有效计数')}</span><strong>${rep.count}</strong><span>${esc(rep.unit || '次')}</span></div>`
          + `<div class="rep-summary-meta">${parts.length ? esc(parts.join(' · ')) : '已结合周期峰值统计，可拖动时间轴逐次复核'}</div>`;
      } else {
        repCard.hidden = true;
        repCard.innerHTML = '';
      }
    }

    const nsCard = byId('national-standard-card');
    if (nsCard) {
      const ns = report.national_standard;
      if (ns && typeof ns.score === 'number') {
        const lvlCls = ns.score >= 80 ? 'is-good' : (ns.score >= 60 ? 'is-pass' : 'is-low');
        nsCard.hidden = false;
        nsCard.innerHTML = `<div class="ns-head"><span class="ns-badge">国标单项参考</span><span class="ns-meta">${esc(ns.gender)} · ${esc(ns.grade_group)}</span></div>`
          + `<div class="ns-score-row"><strong>${Math.round(ns.score)}</strong><span class="ns-unit">分</span><span class="ns-level ${lvlCls}">${esc(ns.level)}</span></div>`
          + `<p class="ns-footnote">依据《国家学生体质健康标准（2014）》单项查表（及格 ≥${esc(ns.pass_threshold)}，满分 ≥${esc(ns.excellent_threshold)}）；完整体测总评还需 BMI、50m 与耐力跑，本项与动作姿态分独立展示。</p>`;
      } else if (sportId === 'fitness_test') {
        nsCard.hidden = false;
        nsCard.innerHTML = `<div class="ns-head"><span class="ns-badge is-neutral">非国标参考</span></div>`
          + `<p class="ns-footnote">当前未同时指定性别与年级，主分仅为动作训练参考分（不等于国标体测上报分）。上传时选择性别与年级可附加国标单项查表。</p>`;
      } else {
        nsCard.hidden = true;
        nsCard.innerHTML = '';
      }
    }

    const tabsBox = byId('angle-tabs');
    const timeline = report.angle_timeline || {};
    const dynamicLabels = (report.curve_labels && Object.keys(report.curve_labels).length)
      ? report.curve_labels
      : { elbow: '肘关节', knee: '膝关节', forearm: '大臂仰角', torso: '躯干倾斜' };
    if (typeof angleNames === 'object') Object.assign(angleNames, dynamicLabels);
    const availableKeys = Object.keys(dynamicLabels).filter(k => Array.isArray(timeline[k]) && timeline[k].length > 0);
    if (tabsBox && availableKeys.length) {
      if (typeof state !== 'undefined' && !availableKeys.includes(state.angle)) state.angle = availableKeys[0];
      tabsBox.innerHTML = availableKeys.map(k =>
        `<button data-angle="${esc(k)}" aria-pressed="${String(typeof state !== 'undefined' && state.angle === k)}">${esc(dynamicLabels[k])}</button>`
      ).join('');
    }

    const isBball = sportId === 'basketball';
    const openCompare = byId('open-compare');
    if (openCompare) openCompare.hidden = !isBball;
    const tplWrap = byId('template-skeleton-wrap');
    if (tplWrap) tplWrap.hidden = !isBball;
    const tplSelect = byId('template-select');
    const tplLabel = byId('template-label');
    if (tplSelect) tplSelect.hidden = !isBball;
    if (tplLabel && !isBball) tplLabel.textContent = `${sportLabel}示范模板待接入`;
  };

  // ==================== Process Evaluation & Lepao Offset UI ====================
  async function refreshProcessEvalDialog() {
    const summaryBox = byId('pe-summary-cards');
    const listBox = byId('pe-workout-list');
    if (!summaryBox || !listBox) return;
    summaryBox.innerHTML = '<p class="small muted">正在加载过程性评价数据</p>';
    listBox.innerHTML = '';
    try {
      const res = await fetch('/api/process-eval/my-summary', { cache: 'no-store' });
      if (!res.ok) throw new Error('请先登录后查看过程性评价');
      const data = await res.json();
      const lepao = data.lepao || {};
      const tc = data.team_credits || {};
      const effRuns = lepao.effective_runs ?? lepao.lepao_offset_runs ?? 0;
      const targetRuns = lepao.target_runs || 50;
      summaryBox.innerHTML = `
        <div class="pe-card"><span>过程综合（统一口径）</span><strong>${data.composite_score == null ? '—' : `${data.composite_score}<small>分</small>`}</strong><em>${esc(data.grade_level || '待评定')} · AI均分 ${data.ai_average_score == null ? '—' : data.ai_average_score}</em></div>
        <div class="pe-card"><span>学期作业打卡</span><strong>${data.homework_checkins_done || 0} / ${data.homework_checkins_target || 0}</strong><em>公体 · 专项 · 校队</em></div>
        <div class="pe-card"><span>乐跑总抵扣（目标${targetRuns}次）</span><strong>${effRuns} / ${targetRuns}<small>次</small></strong><em>手环 ${lepao.lepao_offset_runs || 0} + 校队 ${tc.team_offset_runs || 0} · ${lepao.progress_percent || 0}%</em></div>
        <div class="pe-card"><span>校队加分与请假</span><strong>+${tc.team_bonus_points || 0}<small>分</small></strong><em>出勤 ${tc.sessions_attended || 0} 次 · 已批请假 ${data.approved_leaves_count || 0} 次</em></div>
      `;
      const workouts = data.recent_workouts || [];
      listBox.innerHTML = workouts.length ? workouts.map(w => {
        const sp = ms.catalog.find(s => s.id === w.sport);
        const sName = sp ? sp.name : w.sport;
        const bp = (w.systolic_bp && w.diastolic_bp) ? ` · 血压 ${w.systolic_bp}/${w.diastolic_bp}` : '';
        const tierTag = w.is_valid ? (w.duration_minutes < 30 ? '15分热身档' : '30分标准档') : '未达标';
        return `<div class="pe-workout-row">
          <div>
            <strong>${esc(sName)} · ${w.duration_minutes} min</strong>
            <span class="pe-pill ${w.is_valid ? 'ok' : 'bad'}">${w.is_valid ? `${tierTag} · 抵扣 ${w.lepao_offset_runs} 次乐跑` : '未达有效标准'}</span>
            <p class="small muted" style="margin:4px 0 0">平均心率 ${w.avg_hr} bpm${bp}${w.invalid_reason ? ' · ' + esc(w.invalid_reason) : ''}</p>
          </div>
          <button type="button" class="text-button" data-pe-del="${esc(w.id)}">删除</button>
        </div>`;
      }).join('') : '<p class="small muted">暂无手环运动同步记录，可在上方标准接口区模拟一次校内运动核算抵扣（15分钟热身档 0.5次 / 30分钟标准心率档 1次）</p>';
      if (typeof window.refreshStudentAttendance === 'function') window.refreshStudentAttendance();
    } catch (err) {
      summaryBox.innerHTML = `<p class="error-message">${esc(err.message)}</p>`;
    }
  }

  byId('process-eval-open')?.addEventListener('click', () => {
    const dlg = byId('process-eval-dialog');
    if (!dlg) return;
    populateSportSelects();
    if (!dlg.open) dlg.showModal();
    refreshProcessEvalDialog();
  });
  byId('process-eval-close')?.addEventListener('click', () => byId('process-eval-dialog')?.close());
  // Allow clicking outside backdrop on any modal dialog to dismiss smoothly
  document.addEventListener('click', event => {
    if (event.target && event.target.tagName === 'DIALOG' && event.target.open) {
      const rect = event.target.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) event.target.close();
    }
  });

  byId('pe-workout-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const errEl = byId('pe-form-error');
    if (errEl) errEl.hidden = true;
    const btn = byId('pe-workout-submit');
    if (btn) btn.disabled = true;
    try {
      const payload = {
        sport: byId('pe-workout-sport')?.value || 'basketball',
        duration_minutes: Number(byId('pe-duration')?.value || 30),
        avg_hr: Number(byId('pe-avg-hr')?.value || 138),
        systolic_bp: byId('pe-sbp')?.value ? Number(byId('pe-sbp').value) : null,
        diastolic_bp: byId('pe-dbp')?.value ? Number(byId('pe-dbp').value) : null,
        campus_verified: Boolean(byId('pe-campus')?.checked),
        source: 'wearable_sync',
      };
      const res = await fetch('/api/process-eval/workouts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '同步失败');
      await refreshProcessEvalDialog();
    } catch (err) {
      if (errEl) { errEl.textContent = err.message; errEl.hidden = false; }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  byId('pe-workout-list')?.addEventListener('click', async event => {
    const btn = event.target.closest && event.target.closest('[data-pe-del]');
    if (!btn) return;
    btn.disabled = true;
    try {
      await fetch('/api/process-eval/workouts/' + encodeURIComponent(btn.dataset.peDel), { method: 'DELETE' });
      await refreshProcessEvalDialog();
    } catch { btn.disabled = false; }
  });

  window.renderClassProcessEval = async function (classId) {
    const box = byId('class-process-eval');
    if (!box || !classId) return;
    box.innerHTML = '<p class="small muted">正在加载学期过程性评价汇总</p>';
    try {
      const res = await fetch('/api/classes/' + encodeURIComponent(classId) + '/process-eval', { cache: 'no-store' });
      if (!res.ok) throw new Error('过程评价加载失败');
      const data = await res.json();
      window.__lastClassProcessEval = data;
      if (typeof window.renderClassGovernance === 'function') {
        window.renderClassGovernance(classId, data.rules);
      }
      const rows = data.rows || [];
      const targetRuns = (data.rules && data.rules.semester_lepao_target_runs) || 50;
      if (!rows.length) { box.innerHTML = '<p class="empty-note">暂无学生数据</p>'; return; }
      box.innerHTML = `<div class="table-scroll"><table class="work-table">
        <thead><tr><th>学生</th><th>规则均分</th><th>课后打卡</th><th>乐跑抵扣（含校队）</th><th>校队加分 / 请假</th><th>过程综合</th></tr></thead>
        <tbody>${rows.map(r => {
          const eff = r.effective_lepao_runs ?? r.lepao_offset_runs;
          const teamTag = r.team_offset_runs ? `（含校队 ${r.team_offset_runs}）` : '';
          const miss = (r.missing_items && r.missing_items.length) ? `<div class="small muted">缺：${esc(r.missing_items.join('、'))}</div>` : '';
          const gCls = (r.composite_score >= 80) ? 'ok' : (r.composite_score >= 60 ? 'is-pending' : 'bad');
          return `<tr>
          <td>${esc(r.username)}</td>
          <td class="num">${r.ai_average == null ? '—' : r.ai_average + ' 分'}</td>
          <td class="num">${r.checkins_done} / ${r.checkins_target}</td>
          <td class="num">${eff} / ${targetRuns} 次${teamTag}</td>
          <td class="num">${r.team_bonus_points ? '+' + r.team_bonus_points + ' 分' : '0'} · 假 ${r.approved_leaves_count || 0}</td>
          <td class="num"><strong>${r.composite_score == null ? '—' : r.composite_score + ' 分'}</strong> <span class="pe-pill ${gCls}">${esc(r.grade_level || '')}</span>${miss}</td>
        </tr>`;
        }).join('')}</tbody></table></div>`;
    } catch (err) {
      box.innerHTML = `<p class="empty-note">${esc(err.message)}</p>`;
    }
  };

  function bindLiquidGlassSheen() {
    const panels = document.querySelectorAll('#upload-page .upload-main, #upload-page .shooting-notes');
    panels.forEach(panel => {
      if (panel.dataset.glassBound) return;
      panel.dataset.glassBound = '1';
      panel.addEventListener('pointermove', event => {
        const rect = panel.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = ((event.clientX - rect.left) / rect.width) * 100;
        const y = ((event.clientY - rect.top) / rect.height) * 100;
        panel.style.setProperty('--glass-mx', x.toFixed(1) + '%');
        panel.style.setProperty('--glass-my', y.toFixed(1) + '%');
        panel.style.setProperty('--glass-glow', '0.46');
      });
      panel.addEventListener('pointerleave', () => {
        panel.style.setProperty('--glass-mx', '22%');
        panel.style.setProperty('--glass-my', '14%');
        panel.style.setProperty('--glass-glow', '0.32');
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { renderSportPicker(); populateSportSelects(); loadSportsCatalog(); bindLiquidGlassSheen(); });
  } else {
    renderSportPicker();
    populateSportSelects();
    loadSportsCatalog();
    bindLiquidGlassSheen();
  }
})();
