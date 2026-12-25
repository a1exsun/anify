// 普通脚本而非 ES module：浏览器以 file:// 直接打开时不能加载 module。Node 侧用 import 执行后读同一个全局对象。
globalThis.ProgressModel = (() => {
  const STATUS = {
    accepted: '已验收',
    review: '待验收',
    doing: '进行中',
    blocked: '受阻',
    planned: '未开始',
  };
  const EVIDENCE = {
    review: '人工核对',
    mock: '模拟环境',
    'local-real': '本地真实运行',
    'cloud-real': '云端真实服务',
  };

  const FORBIDDEN = [
    [/[a-z][a-z0-9+.-]*:\/\/|\bwww\./i, '网址'],
    [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, '邮箱'],
    [/(^|[^\w.])(~|\/(Users|home|private|tmp|var|etc))\/|[a-z]:\\/i, '本机路径'],
    [/\b(task|ctx|msg|run|session)[_:][\w-]{6,}/i, '内部编号'],
    [/(事项|工单|台账|issue|ticket)\s*[#＃:：]?\s*\d+|[#＃]\d+/i, '内部编号'],
    [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i, '内部编号'],
    [/\b(?=[a-f]*\d)(?=\d*[a-f])[0-9a-f]{7,40}\b/i, '提交号'],
    [/workers\.dev|\bWorker\b|令牌|账户号|account id/i, '账户与权限细节'],
    [/\b(sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza)[-_]?[\w-]{12,}|\bBearer\s+\S+|-----BEGIN/i, '疑似密钥'],
  ];

  const MILESTONE_KEYS = ['id', 'code', 'title', 'goal', 'gate', 'preview', 'tasks'];
  const TASK_KEYS = ['id', 'title', 'status', 'progress', 'blocker', 'evidence', 'updatedAt'];
  const PREVIEW_KEYS = ['text', 'at'];
  const EVIDENCE_KEYS = ['kind', 'text', 'at'];
  const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

  function validate(data, now = Date.now()) {
    const errors = [];
    const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const text = (value, at, required = true) => {
      if (typeof value !== 'string') return errors.push(`${at}：必须是文字`);
      if (required && !value.trim()) return errors.push(`${at}：不能为空`);
      for (const [pattern, label] of FORBIDDEN) if (pattern.test(value)) errors.push(`${at}：含有不可公开的${label}`);
    };
    const time = (value, at) => {
      const ms = ISO.test(value) ? Date.parse(value) : NaN;
      // Date.parse 会把 2 月 30 日顺延，往返比较才能挡住不存在的日期。
      if (Number.isNaN(ms) || new Date(ms).toISOString().replace('.000Z', 'Z') !== value) errors.push(`${at}：须为 UTC 时间，如 2026-01-31T08:00:00Z`);
      else if (ms > now + 60_000) errors.push(`${at}：晚于当前时间`);
    };
    const keys = (value, allowed, at) => {
      for (const key of Object.keys(value)) if (!allowed.includes(key)) errors.push(`${at}：未知字段 ${key}`);
    };
    const ids = new Set();
    const id = (value, at) => {
      if (typeof value !== 'string' || !/^[a-z][a-z0-9-]*$/.test(value)) errors.push(`${at}：id 只能用小写字母、数字和连字符`);
      else if (ids.has(value)) errors.push(`${at}：id ${value} 重复`);
      ids.add(value);
    };

    if (!isObject(data) || !Array.isArray(data.milestones)) return ['数据：缺少 milestones 列表'];
    keys(data, ['title', 'milestones'], '数据');
    text(data.title, '标题');

    data.milestones.forEach((m, i) => {
      if (!isObject(m)) return errors.push(`里程碑 ${i + 1}：必须是对象`);
      const at = `里程碑 ${m.code ?? i + 1}`;
      keys(m, MILESTONE_KEYS, at);
      id(m.id, at);
      for (const key of ['code', 'title', 'goal', 'gate']) text(m[key], `${at}.${key}`);
      if (m.preview !== null) {
        if (!isObject(m.preview)) errors.push(`${at}.preview：没有实测请写 null`);
        else {
          keys(m.preview, PREVIEW_KEYS, `${at}.preview`);
          text(m.preview.text, `${at}.preview`);
          time(m.preview.at, `${at}.preview.at`);
        }
      }
      if (!Array.isArray(m.tasks)) return errors.push(`${at}：缺少 tasks 列表，尚未拆分请写 []`);

      m.tasks.forEach((t, j) => {
        if (!isObject(t)) return errors.push(`${at} 任务 ${j + 1}：必须是对象`);
        const where = `任务 ${t.id ?? `${at}/${j + 1}`}`;
        keys(t, TASK_KEYS, where);
        id(t.id, where);
        text(t.title, `${where}.title`);
        text(t.progress, `${where}.progress`);
        text(t.blocker, `${where}.blocker`, false);
        time(t.updatedAt, `${where}.updatedAt`);
        if (!Object.hasOwn(STATUS, t.status)) errors.push(`${where}：未知状态 ${t.status}`);
        if (t.status === 'blocked' && !t.blocker) errors.push(`${where}：受阻必须写明阻塞原因`);
        if (t.status !== 'blocked' && t.blocker) errors.push(`${where}：只有受阻任务可以填写阻塞原因`);
        if (!Array.isArray(t.evidence)) return errors.push(`${where}：缺少 evidence 列表`);
        if (['accepted', 'review'].includes(t.status) && !t.evidence.length) errors.push(`${where}：${STATUS[t.status]}必须附证据`);
        t.evidence.forEach((e, k) => {
          const spot = `${where} 证据 ${k + 1}`;
          if (!isObject(e)) return errors.push(`${spot}：必须是对象`);
          keys(e, EVIDENCE_KEYS, spot);
          if (!Object.hasOwn(EVIDENCE, e.kind)) errors.push(`${spot}：未知类型 ${e.kind}`);
          text(e.text, spot);
          time(e.at, `${spot}.at`);
        });
      });
    });
    return errors;
  }

  // 只数已验收。向下取整，避免没做完就显示 100%；没有任务时为 null，不当作 0% 或 100%。
  function summarize(tasks) {
    const counts = Object.fromEntries(Object.keys(STATUS).map((s) => [s, 0]));
    for (const t of tasks) counts[t.status] += 1;
    const total = tasks.length;
    return { total, counts, accepted: counts.accepted, percent: total ? Math.floor((counts.accepted * 100) / total) : null };
  }

  const allTasks = (data) => data.milestones.flatMap((m) => m.tasks);
  const previewed = (data) => data.milestones.filter((m) => m.preview);
  const updatedAt = (data) => [...allTasks(data).map((t) => t.updatedAt), ...previewed(data).map((m) => m.preview.at)].sort().at(-1) ?? null;

  return { STATUS, EVIDENCE, validate, summarize, allTasks, previewed, updatedAt };
})();
