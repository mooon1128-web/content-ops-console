(() => {
  const PromotionData = globalThis.PromotionData;
  const STORAGE_KEY = "xhs_media_placements_v1";
  const PLACEMENTS_STATUS_BACKUP_KEY = "xhs_media_placements_before_status_migration_v1";
  const CREATORS_STORAGE_KEY = "xhs_media_creators_v1";
  const MIRROR_CREATORS_STORAGE_KEYS = ["xhs_media_creators_seed_v2"];
  const CREATORS_BACKUP_STORAGE_KEY = "xhs_media_creators_before_last_classification_v1";
  const CREATOR_TYPES_STORAGE_KEY = "xhs_media_creator_types_v1";
  const LOCAL_META_STORAGE_KEY = "xhs_media_local_meta_v1";
  const MONTHLY_BUDGETS_STORAGE_KEY = "xhs_media_monthly_budgets_v1";
  const RECOVERY_DONE_KEY = "xhs_media_recovery_20260712_done";
  const SNAPSHOT_RESTORE_DONE_KEY = "xhs_media_snapshot_restore_20260712_done";
  const MORNING_RECOVERY_DONE_KEY = "xhs_media_morning_recovery_20260713_done";
  const RECOVERY_CREATORS_KEYS = ["xhs_media_creators_t", "xhs_media_creators_c", "xhs_media_creators_backup", CREATORS_BACKUP_STORAGE_KEY];
  const RECOVERY_PLACEMENTS_KEYS = ["placements_c", "xhs_media_placements_c", "xhs_media_placements_t", PLACEMENTS_STATUS_BACKUP_KEY];
  const CURRENT_DATA_URL = "current-data.json?v=20260712-confirmed";
  const MORNING_RECOVERY_URL = "recovered-creators-20260713-morning.json?v=20260713-morning";
  const API_URL = "/api/xhs-media/state";
  const CREATORS_SEED_URL = "creators-seed.json?v=20260710-seed-data";
  const CREATORS_SEED_SOURCE = "合作博主合并排序表.xlsx";
  const MIN_SEED_CREATOR_ROWS = 450;
  const LEGACY_TEST_PLACEMENT_IDS = new Set(["placement-1", "placement-2", "placement-3"]);
  const LEGACY_TEST_CREATORS = new Set(["梨梨爱护肤", "小鱼的生活研究所", "月月穿搭日记"]);
  const WHOLESALE_PRODUCTS_API = "/api/content-ops/wholesale-products";
  const DEFAULT_WHOLESALE_ADMIN_URL = "https://pupuhome-wholesale.onrender.com/admin.html";
  const WHOLESALE_PRODUCTS_FALLBACK_URL = "../wholesale-portal/data/products.json";
  const WHOLESALE_PORTAL_URL = "https://pupuhome-wholesale.onrender.com/partner.html";
  const WHOLESALE_KEYS = {
    inventory: "mtm_wholesale_inventory_v1",
    productSettings: "mtm_wholesale_product_settings_v1",
    customProducts: "mtm_wholesale_custom_products_v1",
    costSettings: "mtm_wholesale_cost_settings_v1",
  };
  const statuses = ["待建联", "待寄样", "已寄样", "已签收", "脚本已确认", "等待发布", "已发布"];
  const sampleStatuses = ["未寄样", "待寄样", "已寄样", "寄样中", "已签收", "无需寄样"];
  const draftStatuses = ["未申请", "已申请", "已通过", "需修改", "无需申请"];
  const creatorTiers = ["素人", "KOC", "腰部达人", "头部达人", "垂类博主", "品牌合作方"];
  const creatorTypes = ["未分类", "美女头像博主", "好物开箱博主", "玩偶头像博主", "vlog博主", "口播博主", "剧情种草博主", "母婴博主", "宠物博主", "家居博主", "穿搭博主", "美妆护肤博主"];
  const creatorOutreachStatuses = ["待建联", "草稿已生成", "已发出", "已回复", "已加微信", "不合适"];
  const contentTypes = ["测评种草", "合集植入", "单品笔记", "探店体验", "直播预热", "活动宣发", "买手推荐"];
  const platformOptions = ["小红书", "抖音"];
  const priorityRank = { 最高: 1, 高: 2, 中: 3, 低: 4, 暂无: 5 };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const uid = () => `xhs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
  const number = (value) => Number(value || 0);
  const money = (value) => `¥${Math.round(number(value)).toLocaleString("zh-CN")}`;
  const compact = (value) => number(value).toLocaleString("zh-CN");
  const percent = (value) => Number.isFinite(value) ? `${(value * 100).toFixed(value >= .1 ? 0 : 1)}%` : "无";
  const ratio = (value) => Number.isFinite(value) ? value.toFixed(2) : "无";
  const placementPlatform = (item) => platformOptions.includes(item?.platform) ? item.platform : "小红书";
  const today = () => new Date().toISOString().slice(0, 10);
  const creatorKey = (name) => String(name || "").replace(/\s+/g, "").toLowerCase();
  // Nicknames are editable and may differ only by punctuation. They are not IDs.
  const creatorId = () => `creator-${crypto.randomUUID()}`;
  const normalizeProfileLink = (value) => {
    const text = String(value || "").trim();
    const embeddedUrl = text.match(/https?:\/\/[^\s<>"'，。]+/i)?.[0];
    if (embeddedUrl) return embeddedUrl.replace(/[)\]】》]+$/, "");
    if (/^www\./i.test(text)) return `https://${text}`;
    if (/^(?:xiaohongshu\.com|xhslink\.com)\//i.test(text)) return `https://${text}`;
    return "";
  };
  const fanCountFromText = (value) => {
    const text = String(value || "").trim().toLowerCase().replaceAll(",", "");
    const match = text.match(/([0-9]+(?:\.[0-9]+)?)/);
    if (!match) return number(value);
    const base = Number(match[1]);
    return Math.round((text.includes("w") || text.includes("万")) ? base * 10000 : base);
  };
  const creatorTierByFans = (fans) => {
    const count = number(fans);
    if (count >= 200000) return "头部";
    if (count >= 30000) return "中部";
    if (count >= 3000) return "尾部";
    return "素人";
  };
  const daysSince = (value) => {
    if (!value) return NaN;
    const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return NaN;
    const now = new Date(`${today()}T00:00:00`);
    return Math.floor((now - date) / 86400000);
  };
  const progress = (value) => {
    const match = String(value || "0/1").match(/(\d+)\s*(?:\/|of|条|篇)\s*(\d+)?/i);
    if (!match) return { done: 0, required: 1, label: "0/1" };
    const done = number(match[1]);
    const required = number(match[2] || 1) || 1;
    return { done, required, label: `${done}/${required}` };
  };
  const normalizePlacementStatus = (value, item = {}) => {
    if (String(item.publishedAt || "").trim() || normalizeProfileLink(item.url)) return "已发布";
    const aliases = {
      待建联: "待建联",
      建联中: "待建联",
      已建联未回复: "待建联",
      待寄样: "待寄样",
      寄样中: "已寄样",
      已寄样: "已寄样",
      已签收待发布: "已签收",
      已签收: "已签收",
      脚本确认: "脚本已确认",
      脚本已确认: "脚本已确认",
      排期中: "等待发布",
      已跟进: "等待发布",
      已发布部分: "等待发布",
      等待发布: "等待发布",
      已发布: "已发布",
      复盘完成: "已发布",
    };
    const normalizedValue = aliases[value] || value;
    if (
      String(item.sampleTrackingNumber || item.trackingNumber || item.shippingTrackingNumber || item.expressNo || item.logisticsNo || "").trim() &&
      !["已签收", "脚本已确认", "等待发布", "已发布"].includes(normalizedValue)
    ) return "已寄样";
    if (aliases[value]) return aliases[value];
    if (item.sampleStatus === "已签收") return "已签收";
    if (item.sampleStatus === "已寄样" || item.sampleStatus === "寄样中") return "已寄样";
    return "待建联";
  };
  const statusClass = (status) => ({
    待建联: "status-slate",
    待寄样: "status-amber",
    已寄样: "status-blue",
    已签收: "status-violet",
    脚本已确认: "status-coral",
    等待发布: "status-teal",
    已发布: "status-green",
  }[status] || "status-slate");

  const seedPlacements = [];
  const legacySeedPlacements = [
    {
      id: "placement-1",
      creator: "梨梨爱护肤",
      creatorTier: "垂类博主",
      product: "夏季防晒套组",
      contentType: "测评种草",
      contactMethod: "小红书私信",
      owner: "Chloe",
      status: "复盘完成",
      sampleStatus: "已签收",
      sampleDeliveredAt: "2026-06-29",
      deliverableProgress: "1/1",
      agreedPublishAt: "2026-07-03",
      draftStatus: "已通过",
      draftSubmittedAt: "2026-06-30",
      lastContactAt: "2026-07-04",
      followUpCount: 1,
      creatorResponse: "已发布",
      plannedAt: "2026-07-02",
      publishedAt: "2026-07-03",
      fee: 3800,
      extraCost: 260,
      exposure: 96000,
      clicks: 12800,
      likes: 2100,
      saves: 3280,
      comments: 316,
      shares: 240,
      leads: 184,
      orders: 52,
      gmv: 23800,
      url: "",
      noteTitle: "晒不黑的通勤防晒，我今年只留这套",
      notes: "评论区追问肤感和补涂频率，适合追加一篇通勤补涂场景。",
    },
    {
      id: "placement-2",
      creator: "小鱼的生活研究所",
      creatorTier: "KOC",
      product: "收纳香氛礼盒",
      contentType: "合集植入",
      contactMethod: "微信",
      owner: "Nora",
      status: "已发布",
      sampleStatus: "已签收",
      sampleDeliveredAt: "2026-07-02",
      deliverableProgress: "1/2",
      agreedPublishAt: "2026-07-08",
      draftStatus: "已申请",
      draftSubmittedAt: "2026-07-05",
      lastContactAt: "2026-07-06",
      followUpCount: 1,
      creatorResponse: "已发布第一篇",
      plannedAt: "2026-07-05",
      publishedAt: "2026-07-05",
      fee: 1200,
      extraCost: 180,
      exposure: 38500,
      clicks: 4300,
      likes: 620,
      saves: 880,
      comments: 72,
      shares: 96,
      leads: 46,
      orders: 11,
      gmv: 4980,
      url: "",
      noteTitle: "小卧室变香的7个低成本办法",
      notes: "收藏不错，成交弱，评论更关心留香时间。",
    },
    {
      id: "placement-3",
      creator: "月月穿搭日记",
      creatorTier: "腰部达人",
      product: "早秋通勤衬衫",
      contentType: "单品笔记",
      contactMethod: "小红书私信",
      owner: "Chloe",
      status: "脚本确认",
      sampleStatus: "已签收",
      sampleDeliveredAt: "2026-07-06",
      deliverableProgress: "0/1",
      agreedPublishAt: "2026-07-11",
      draftStatus: "未申请",
      draftSubmittedAt: "",
      lastContactAt: "2026-07-07",
      followUpCount: 0,
      creatorResponse: "已确认脚本方向",
      plannedAt: today(),
      publishedAt: "",
      fee: 5200,
      extraCost: 320,
      exposure: 0,
      clicks: 0,
      likes: 0,
      saves: 0,
      comments: 0,
      shares: 0,
      leads: 0,
      orders: 0,
      gmv: 0,
      url: "",
      noteTitle: "一件衬衫撑住早秋通勤衣橱",
      notes: "脚本需要突出免烫和版型，不要只拍氛围图。",
    },
  ];

  // Legacy device snapshots stay untouched and are never auto-uploaded.
  let cloud=null;

  let placements = [];
  let creators = [];
  let customCreatorTypes = [];
  let monthlyBudgets = {};
  let productCatalog = [];
  let orderingCatalog = [], promotionSkus = {};
  const boardFilters={search:"",category:"all",stage:"all"};
  let boardRecordIds=null;
  let currentUser = null;
  let catalogLoad = null;
  let wholesaleCostStatus = { connected: false, orderCount: 0, costSettingsCount: 0, costSeedCount: 0, customProductCount: 0, reason: "" };
  let selectedProduct = "all";
  let classificationCreatorId = "";
  let activeBriefPlacementId = "";
  let activeBriefDraft = null;
  let activeOutreachCreatorIds = [];
  let selectedCreatorIds = new Set();
  let creatorPage = 1;
  const creatorPageSize = 50;
  let pendingPlacementDeletion = null;
  let selectedFollowupIds = new Set();
  let followupGroups = new Map();
  let conversionOwnerScope = 'all';
  const conversionSaves = new Set();
  const conversionChecks = [['直接带链接', '已带链接'], ['评论回复', '已回复转化评论']];
  let confirmedBulkIds = [];
  let syncMessage = "";
  let apiOnline = false;
  let applyingServerState = false;
  let remoteSaveTimer = null;
  let remoteSaveInFlight = null;
  let remoteSaveQueued = false;
  let remoteLoadInFlight = null;
  let remoteRefreshTimer = null;
  let hasCurrentSessionChanges = false;
  let overviewPeriod = today().slice(0, 7);
  let ledgerPeriod = "all";
  let ledgerPeriodMode = "cycle";

  function loadPlacements() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const source = (Array.isArray(saved) ? saved : structuredClone(seedPlacements)).filter((item) => !isLegacyTestPlacement(item));
      const normalized = source.map((item) => ({ ...item, status: normalizePlacementStatus(item.status, item) }));
      if (Array.isArray(saved) && (saved.length !== source.length || source.some((item, index) => item.status !== normalized[index].status))) {
        if (!localStorage.getItem(PLACEMENTS_STATUS_BACKUP_KEY)) {
          localStorage.setItem(PLACEMENTS_STATUS_BACKUP_KEY, JSON.stringify(saved));
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
      return normalized;
    } catch {
      return [];
    }
  }

  function recoveryCreatorMetrics(rows) {
    return {
      total: rows.length,
      complete: rows.filter(creatorClassificationComplete).length,
      blacklisted: rows.filter((item) => item.isBlacklisted).length,
      seedRows: rows.filter((item) => item.source === CREATORS_SEED_SOURCE).length,
    };
  }

  function recoveryPlacementMetrics(rows) {
    return {
      total: rows.length,
      julyPublished: rows.filter((item) => String(item.publishedAt || "").startsWith("2026-07")).length,
      waiting: rows.filter((item) => !item.publishedAt && (item.plannedAt || item.agreedPublishAt || ["已签收", "脚本已确认", "等待发布"].includes(item.status))).length,
    };
  }

  function recoveryScoreCreators(rows) {
    const metrics = recoveryCreatorMetrics(rows);
    let score = 0;
    score -= Math.abs(metrics.complete - 103) * 10;
    score -= Math.abs(metrics.blacklisted - 2) * 25;
    score += Math.min(metrics.total, 200);
    score -= metrics.seedRows >= MIN_SEED_CREATOR_ROWS ? 500 : 0;
    return score;
  }

  function recoveryScorePlacements(rows) {
    const metrics = recoveryPlacementMetrics(rows);
    let score = 0;
    score -= Math.abs(metrics.julyPublished - 2) * 40;
    score += Math.min(metrics.waiting, 8) * 10;
    score += Math.min(metrics.total, 30);
    score -= rows.some(isLegacyTestPlacement) ? 200 : 0;
    return score;
  }

  function readArrayFromStorage(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function bestRecoveryCandidate(keys, normalize, score, minScore = -Infinity) {
    return keys
      .map((key) => ({ key, rows: readArrayFromStorage(key).map(normalize) }))
      .filter((item) => item.rows.length)
      .map((item) => ({ ...item, score: score(item.rows) }))
      .filter((item) => item.score >= minScore)
      .sort((a, b) => b.score - a.score || b.rows.length - a.rows.length)[0] || null;
  }

  function recoverLocalData() {
    if (localStorage.getItem(RECOVERY_DONE_KEY)) return;
    const currentCreators = readArrayFromStorage(CREATORS_STORAGE_KEY).map(normalizeCreator);
    const currentPlacements = readArrayFromStorage(STORAGE_KEY);
    const currentCreatorMetrics = recoveryCreatorMetrics(currentCreators);
    const currentPlacementMetrics = recoveryPlacementMetrics(currentPlacements);
    const needsCreatorRecovery = currentCreatorMetrics.complete !== 103 || currentCreatorMetrics.blacklisted !== 2 || currentCreatorMetrics.seedRows >= MIN_SEED_CREATOR_ROWS;
    const needsPlacementRecovery = currentPlacementMetrics.julyPublished !== 2 || currentPlacements.some(isLegacyTestPlacement);
    const creatorCandidate = needsCreatorRecovery
      ? bestRecoveryCandidate(RECOVERY_CREATORS_KEYS, normalizeCreator, recoveryScoreCreators)
      : null;
    const placementCandidate = needsPlacementRecovery
      ? bestRecoveryCandidate(RECOVERY_PLACEMENTS_KEYS, (item) => item, recoveryScorePlacements)
      : null;

    if (creatorCandidate && creatorCandidate.score > recoveryScoreCreators(currentCreators)) {
      localStorage.setItem(`xhs_media_creators_before_recovery_${Date.now()}`, JSON.stringify(currentCreators));
      localStorage.setItem(CREATORS_STORAGE_KEY, JSON.stringify(creatorCandidate.rows));
      MIRROR_CREATORS_STORAGE_KEYS.forEach((key) => localStorage.setItem(key, JSON.stringify(creatorCandidate.rows)));
    }

    if (placementCandidate && placementCandidate.score > recoveryScorePlacements(currentPlacements)) {
      localStorage.setItem(`xhs_media_placements_before_recovery_${Date.now()}`, JSON.stringify(currentPlacements));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(placementCandidate.rows.filter((item) => !isLegacyTestPlacement(item))));
    }

    localStorage.setItem(RECOVERY_DONE_KEY, JSON.stringify({
      at: new Date().toISOString(),
      currentCreators: currentCreatorMetrics,
      currentPlacements: currentPlacementMetrics,
      creatorCandidate: creatorCandidate ? { key: creatorCandidate.key, score: creatorCandidate.score, metrics: recoveryCreatorMetrics(creatorCandidate.rows) } : null,
      placementCandidate: placementCandidate ? { key: placementCandidate.key, score: placementCandidate.score, metrics: recoveryPlacementMetrics(placementCandidate.rows) } : null,
    }));
  }

  async function loadRecoveredSnapshot() {
    const creatorMetrics = recoveryCreatorMetrics(creators);
    const placementMetrics = recoveryPlacementMetrics(placements);
    const hasLegacyTests = creators.some(isLegacyTestCreator) || placements.some(isLegacyTestPlacement);
    const hasSavedCreators = readArrayFromStorage(CREATORS_STORAGE_KEY).length > 0;
    const hasSavedPlacements = readArrayFromStorage(STORAGE_KEY).length > 0;
    const rememberSnapshotState = (reason) => {
      localStorage.setItem(SNAPSHOT_RESTORE_DONE_KEY, JSON.stringify({
        at: new Date().toISOString(),
        reason,
        creatorMetrics,
        placementMetrics,
      }));
    };
    if (localStorage.getItem(SNAPSHOT_RESTORE_DONE_KEY) && hasSavedCreators && hasSavedPlacements && !hasLegacyTests) return;
    const alreadyRestored = (
      creatorMetrics.complete === 103 &&
      creatorMetrics.blacklisted === 2 &&
      placementMetrics.julyPublished === 2 &&
      !hasLegacyTests
    );
    if (alreadyRestored) {
      rememberSnapshotState("current-data-confirmed");
      return;
    }
    if (hasSavedCreators && hasSavedPlacements && !hasLegacyTests) {
      rememberSnapshotState("local-edits-preserved");
      return;
    }
    try {
      const response = await fetch(CURRENT_DATA_URL, { cache: "no-store", signal:AbortSignal.timeout(20000) });
      if (!response.ok) return;
      const data = await response.json();
      const recoveredCreators = (Array.isArray(data.creators) ? data.creators : []).map(normalizeCreator).filter((item) => !isLegacyTestCreator(item));
      const recoveredPlacements = (Array.isArray(data.placements) ? data.placements : []).filter((item) => !isLegacyTestPlacement(item));
      const recoveredCreatorMetrics = recoveryCreatorMetrics(recoveredCreators);
      const recoveredPlacementMetrics = recoveryPlacementMetrics(recoveredPlacements);
      if (
        recoveredCreatorMetrics.complete !== 103 ||
        recoveredCreatorMetrics.blacklisted !== 2 ||
        recoveredPlacementMetrics.julyPublished !== 2
      ) return;
      localStorage.setItem(`xhs_media_creators_before_snapshot_restore_${Date.now()}`, JSON.stringify(creators));
      localStorage.setItem(`xhs_media_placements_before_snapshot_restore_${Date.now()}`, JSON.stringify(placements));
      creators = recoveredCreators;
      placements = recoveredPlacements.map((item) => ({ ...item, status: normalizePlacementStatus(item.status, item) }));
      saveCreators();
      savePlacements();
      rememberSnapshotState("snapshot-restored");
      hydrateControls();
      renderAll();
      toast("已恢复到 103 位完善达人、2 个黑名单、2 条7月已发布");
    } catch {
      // Snapshot recovery is optional; local editing remains available.
    }
  }

  async function loadMorningRecovery() {
    if (localStorage.getItem(MORNING_RECOVERY_DONE_KEY)) return;
    try {
      const response = await fetch(MORNING_RECOVERY_URL, { cache: "no-store", signal:AbortSignal.timeout(20000) });
      if (!response.ok) return;
      const data = await response.json();
      const rows = Array.isArray(data.creators) ? data.creators.map(normalizeCreator).filter((item) => item.name) : [];
      if (!rows.length) return;
      const existing = new Set(creators.map((item) => creatorKey(item.name)));
      const missing = rows.filter((item) => !existing.has(creatorKey(item.name)));
      const markDone = () => localStorage.setItem(MORNING_RECOVERY_DONE_KEY, JSON.stringify({
        at: new Date().toISOString(),
        source: data.source || MORNING_RECOVERY_URL,
        candidates: rows.map((item) => item.name),
        restored: missing.map((item) => item.name),
      }));
      if (!missing.length) {
        markDone();
        return;
      }
      localStorage.setItem(`xhs_media_creators_before_morning_recovery_${Date.now()}`, JSON.stringify(creators));
      creators = [...creators, ...missing];
      saveCreators();
      markDone();
      hydrateControls();
      renderAll();
      toast(`已恢复今天上午新增的 ${missing.length} 位达人`);
    } catch {
      // Morning recovery is a one-time safety merge; normal editing remains available.
    }
  }

  function loadCreators() {
    try {
      const primary = parseLocalArray(CREATORS_STORAGE_KEY);
      const backup = parseLocalArray(CREATORS_BACKUP_STORAGE_KEY);
      const seedRows = primary.filter((item) => item?.source === CREATORS_SEED_SOURCE).length;
      if (backup.length && primary.length > backup.length && seedRows >= MIN_SEED_CREATOR_ROWS) {
        localStorage.setItem(CREATORS_STORAGE_KEY, JSON.stringify(backup));
        MIRROR_CREATORS_STORAGE_KEYS.forEach((key) => localStorage.setItem(key, JSON.stringify(backup)));
      }
      const merged = new Map();
      for (const key of [CREATORS_STORAGE_KEY, ...MIRROR_CREATORS_STORAGE_KEYS]) {
        const saved = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(saved)) continue;
        saved.map(normalizeCreator).forEach((creator) => {
          if (!creator.name) return;
          const existing = merged.get(creatorKey(creator.name));
          merged.set(creatorKey(creator.name), existing ? { ...creator, ...existing } : creator);
        });
      }
      return Array.from(merged.values());
    } catch {
      return [];
    }
  }

  function parseLocalArray(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function isLegacyTestPlacement(item) {
    return Boolean(
      item &&
      (LEGACY_TEST_PLACEMENT_IDS.has(item.id) || LEGACY_TEST_CREATORS.has(item.creator)) &&
      !normalizeProfileLink(item.url)
    );
  }

  function isLegacyTestCreator(item) {
    return Boolean(item && LEGACY_TEST_CREATORS.has(item.name));
  }

  function loadLocalMeta() {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_META_STORAGE_KEY));
      return saved && typeof saved === "object" ? saved : {};
    } catch {
      return {};
    }
  }

  function writeLocalMeta(meta) {
    localStorage.setItem(LOCAL_META_STORAGE_KEY, JSON.stringify({
      ...loadLocalMeta(),
      ...meta,
    }));
  }

  function markLocalChanged() {
    const clientUpdatedAt = new Date().toISOString();
    hasCurrentSessionChanges = true;
    writeLocalMeta({ clientUpdatedAt, needsSync: true });
    return clientUpdatedAt;
  }

  function markServerSynced(serverUpdatedAt, clientUpdatedAt) {
    hasCurrentSessionChanges = false;
    writeLocalMeta({
      clientUpdatedAt: clientUpdatedAt || loadLocalMeta().clientUpdatedAt || serverUpdatedAt || new Date().toISOString(),
      serverUpdatedAt: serverUpdatedAt || new Date().toISOString(),
      needsSync: false,
    });
  }


  function localStateIsNewerThanRemote(remoteState, localState) {
    const meta = loadLocalMeta();
    if (!meta.needsSync || !meta.clientUpdatedAt || !hasUsefulXhsState(localState)) return false;
    const localTime = Date.parse(meta.clientUpdatedAt);
    const remoteTime = Date.parse(remoteState?.clientUpdatedAt || remoteState?.updatedAt || "");
    if (!Number.isFinite(localTime)) return false;
    const local = xhsStateCounts(localState);
    const remote = xhsStateCounts(remoteState);
    const remoteIsOlder = !Number.isFinite(remoteTime) || localTime > remoteTime;
    return remoteIsOlder && local.creators >= remote.creators && local.placements >= remote.placements;
  }

  function saveCreators(options = {}) { if(options.remote!==false) scheduleServerSave(); }

  function loadCustomCreatorTypes() {
    try {
      const saved = JSON.parse(localStorage.getItem(CREATOR_TYPES_STORAGE_KEY));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveCustomCreatorTypes(options = {}) { if(options.remote!==false) scheduleServerSave(); }

  function loadMonthlyBudgets() {
    try {
      const saved = JSON.parse(localStorage.getItem(MONTHLY_BUDGETS_STORAGE_KEY));
      return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
    } catch {
      return {};
    }
  }

  function saveMonthlyBudgets(options = {}) { if(options.remote!==false) scheduleServerSave(); }

  function savePlacements(options = {}) { if(options.remote!==false) scheduleServerSave(); }

  function writeLocalState(options = {}) { /* Shared state does not require a browser mirror. */ }

  function xhsStateCounts(state) {
    return {
      creators: Array.isArray(state?.creators) ? state.creators.length : 0,
      placements: Array.isArray(state?.placements) ? state.placements.length : 0,
    };
  }

  function hasUsefulXhsState(state) {
    const counts = xhsStateCounts(state);
    return counts.creators > 0 || counts.placements > 0;
  }

  function xhsRevisionTime(state) {
    const parsed = Date.parse(state?.updatedAt || state?.clientUpdatedAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function localServerRevisionTime() {
    const parsed = Date.parse(loadLocalMeta().serverUpdatedAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function localClientRevisionTime() {
    const parsed = Date.parse(loadLocalMeta().clientUpdatedAt || "");
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function shouldSkipRemoteApply(remoteState, localState, options = {}) {
    if (options.force) return false;
    if (hasPendingLocalSync()) return false;
    const remoteTime = xhsRevisionTime(remoteState);
    if (!remoteTime || remoteTime > localServerRevisionTime()) return false;
    const remote = xhsStateCounts(remoteState);
    const local = xhsStateCounts(localState);
    return remote.creators === local.creators && remote.placements === local.placements;
  }

  function remoteStateShouldWin(remoteState, localState) {
    if (!hasUsefulXhsState(localState)) return true;
    if (!hasUsefulXhsState(remoteState)) return false;
    const remoteTime = xhsRevisionTime(remoteState);
    const localTime = localClientRevisionTime();
    const remote = xhsStateCounts(remoteState);
    const local = xhsStateCounts(localState);
    if (remoteTime && (!localTime || remoteTime >= localTime)) return true;
    if (remote.creators > local.creators || remote.placements > local.placements) return true;
    return false;
  }

  function hasOpenEditorDialog() {
    return $$("dialog").some((dialog) => dialog.open);
  }

  function isRemoteDataRegression(remoteState, localState) {
    const remote = xhsStateCounts(remoteState);
    const local = xhsStateCounts(localState);
    if (!hasUsefulXhsState(localState)) return false;
    if (!hasUsefulXhsState(remoteState)) return true;
    if (local.creators >= 50 && remote.creators < Math.floor(local.creators * 0.5)) return true;
    if (local.placements >= 10 && remote.placements < Math.floor(local.placements * 0.5)) return true;
    return false;
  }

  function backupLocalState(reason) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    localStorage.setItem(`xhs_media_creators_backup_${reason}_${stamp}`, JSON.stringify(creators));
    localStorage.setItem(`xhs_media_placements_backup_${reason}_${stamp}`, JSON.stringify(placements));
    localStorage.setItem(`xhs_media_creator_types_backup_${reason}_${stamp}`, JSON.stringify(customCreatorTypes));
    localStorage.setItem(`xhs_media_monthly_budgets_backup_${reason}_${stamp}`, JSON.stringify(monthlyBudgets));
  }

  function xhsStatePayload() {
    const meta = loadLocalMeta();
    return {
      creators,
      placements,
      customCreatorTypes,
      monthlyBudgets,
      clientUpdatedAt: meta.clientUpdatedAt || new Date().toISOString(),
    };
  }

  function scheduleServerSave(){cloud?.changed();}
  async function flushServerSave(){return cloud?await cloud.flush():false;}
  function syncServerInBackground(){flushServerSave().then(ok=>{if(ok)toast('服务器已确认保存');else toast('尚未完成同步，请查看顶部状态')});}
  function scheduleServerRefresh(){/* SharedSync owns one refresh timer. */}
  function refreshServerSoon(){cloud?.refresh();}
  async function saveServerState(){return flushServerSave();}
  async function loadServerState(){return cloud?.refresh();}

  function loadLocalJson(key, fallback) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved ?? fallback;
    } catch {
      return fallback;
    }
  }

  function firstNumber(...values) {
    for (const value of values) {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
  }

  function normalizeProduct(product) {
    const unitCost = firstNumber(product.unitCost, product.cost, product.productCost, product.purchaseCost);
    return {
      id: String(product.id || product.code || product.name || ""),
      code: String(product.code || product.sku || product.productCode || ""),
      name: String(product.name || ""),
      category: String(product.sourceCategory || product.category || ""),
      sourceCategory:String(product.sourceCategory || product.category || ""),
      status: String(product.status || product.stockStatus || "需确认"),
      price: number(product.price),
      unitCost,
      costSource: String(product.costSource || (unitCost ? "订货后台成本" : "")),
      costConnected: Boolean(product.costConnected && PromotionData.amount(product.unitCost ?? product.cost)!==null),
      costComponents: Array.isArray(product.costComponents) ? product.costComponents : [],
      unit: String(product.unit || "件"),
      image: String(product.image || product.imageUrl || ""),
      backendUrl: String(product.backendUrl || ""),
      specifications: String(product.specifications || ""),
      packText: String(product.packText || ""),
    };
  }

  function catalogStatus(message, failed = false) {
    const el = $("#catalog-sync-status");
    if (el) { el.textContent = message; el.classList.toggle('sync-warning', failed); }
  }

  let catalogCheckedAt=0;
  async function loadWholesaleProducts(options = {}) {
    if (catalogLoad) return catalogLoad;
    const button = $("#sync-wholesale-products");
    if (button) { button.disabled = true; button.textContent = "同步中…"; }
    catalogStatus("正在读取订货后台已保存的产品…");
    catalogLoad = (async () => {
      try {
        const response = await fetch(`${WHOLESALE_PRODUCTS_API}?url=${encodeURIComponent(DEFAULT_WHOLESALE_ADMIN_URL)}${options.manual?'&refresh=1':''}`, {cache:"no-store", signal:AbortSignal.timeout(25000)});
        const payload = await response.json();
        if (!response.ok) throw Error(payload.error || "订货后台暂时无法连接");
        if (!Array.isArray(payload.products)) throw Error("产品数据格式异常");
        const next = Array.from(new Map(payload.products.map(normalizeProduct).filter(p=>p.id&&p.name).map(p=>[p.id,p])).values());
        // A partial upstream response must never replace a previously complete live catalog.
        const complete = payload.catalogConnected === true;
        if (complete || !orderingCatalog.length) orderingCatalog = next;
        rebuildPromotionCatalog();
        catalogCheckedAt=Date.now();
        wholesaleCostStatus = {connected:Boolean(payload.costConnected),orderCount:number(payload.orderCount),costSettingsCount:number(payload.costSettingsCount),costSeedCount:number(payload.costSeedCount),customProductCount:number(payload.customProductCount),reason:String(payload.costConnectionReason||'')};
        renderProductPickerOptions(); updatePlacementProductCostDisplay();
        if (!hasOpenEditorDialog()&&!document.activeElement?.matches("input,textarea,select")) {hydrateControls();renderAll();}
        if (complete) {
          catalogStatus(`已同步 ${orderingCatalog.length} 款订货商品 · 推广专用 ${productCatalog.length-orderingCatalog.length} 款 · ${new Date(payload.syncedAt).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}`);
          if (options.manual) toast(`订货产品已同步：${productCatalog.length} 款`);
        } else {
          const reason = payload.catalogConnectionReason === 'missing-credentials' ? '订货后台连接账号尚未配置' : '订货后台最新资料读取失败';
          catalogStatus(`${reason}；暂显示 ${productCatalog.length} 款已有产品，新增产品和最新状态待同步。`, true);
          if (options.manual) toast('尚未完成最新产品同步，请查看产品区提示');
        }
        return complete;
      } catch (error) {
        catalogStatus(`同步失败：${error.name==='TimeoutError'?'订货后台响应超时':error.message}。${productCatalog.length?'保留上次产品，请重试。':'请重试连接。'}`, true);
        if (options.manual) toast('产品同步未完成，已有记录和已选产品已保留');
        return false;
      } finally {
        catalogLoad = null;
        if (button) {button.disabled=false;button.textContent='同步订货产品';}
      }
    })();
    return catalogLoad;
  }

  function rebuildPromotionCatalog(){
    productCatalog=PromotionData.extendCatalog(orderingCatalog,promotionSkus,placements);
  }
  function openPromotionCatalog(productId=''){
    globalThis.PromotionCatalogUI.open({catalog:()=>productCatalog,notify:toast,save:async value=>{
      promotionSkus={...promotionSkus,[value.id]:value};rebuildPromotionCatalog();renderAll();cloud.changed();return await cloud.flush();
    }},productId);
  }
  function productUrl(product) {
    if (product?.promotionOnly) return `/xhs-media/?catalog=${encodeURIComponent(product.id)}`;
    if (product?.backendUrl) return product.backendUrl;
    const query = encodeURIComponent(product?.code || product?.name || "");
    return `${WHOLESALE_PORTAL_URL}${query ? `?product=${query}` : ""}`;
  }

  function findCatalogProduct(value) {
    return PromotionData.findProduct(value,productCatalog);
  }

  function productForPlacement(item) {
    return findCatalogProduct(item.productId) || findCatalogProduct(item.productCode) || findCatalogProduct(item.product);
  }

  function placementProducts(item) {return PromotionData.resolvePlacement(item,productCatalog).products;}

  function placementProductName(item) {return productNamesForPlacement(item).join('、') || '未填产品';}

  function placementProductDisplay(item) {
    const resolved=PromotionData.resolvePlacement(item,productCatalog);
    return [...resolved.products.map(product=>`<a href="${escapeHtml(productUrl(product))}" target="_blank" rel="noreferrer">${escapeHtml(product.name)}</a>`),
      ...resolved.unresolved.map(text=>`<span title="商品对应待确认">${escapeHtml(text)}（待核）</span>`)].join('、') || '未填产品';
  }

  function productKeysForPlacement(item) {
    const values = [
      item.product,
      item.productId,
      item.productCode,
      ...(Array.isArray(item.productIds) ? item.productIds : String(item.productIds || "").split(",")),
      ...(Array.isArray(item.productCodes) ? item.productCodes : String(item.productCodes || "").split(",")),
      ...productSegments(item.product),
      ...placementProducts(item).flatMap((product) => [product.id, product.code, product.name, productOptionLabel(product)]),
    ];
    return new Set(values.map(productLookupKey).filter(Boolean));
  }

  function productKeysForPlacementForm(form) {
    const values = [
      form.elements.product?.value,
      form.elements.productId?.value,
      form.elements.productCode?.value,
      ...(form.elements.productIds?.value || "").split(","),
      ...(form.elements.productCodes?.value || "").split(","),
      ...productSegments(form.elements.product?.value || ""),
      ...selectedWholesaleProductsFromForm().flatMap((product) => [product.id, product.code, product.name, productOptionLabel(product)]),
    ];
    return new Set(values.map(productLookupKey).filter(Boolean));
  }

  function findDuplicateCooperationsFromForm() {
    const form = $("#placement-form");
    if (!form) return [];
    const creatorName = String(form.elements.creator?.value || "").trim();
    if (!creatorName) return [];
    const currentId = String(form.elements.id?.value || "");
    const draftKeys = productKeysForPlacementForm(form);
    if (!draftKeys.size) return [];
    return placements
      .filter((item) => item.id !== currentId && creatorKey(item.creator) === creatorKey(creatorName))
      .map((item) => {
        const matched = [...productKeysForPlacement(item)].filter((key) => draftKeys.has(key));
        return matched.length ? { item, matched } : null;
      })
      .filter(Boolean)
      .sort((a, b) => String(placementDate(b.item) || b.item.updatedAt || "").localeCompare(String(placementDate(a.item) || a.item.updatedAt || "")));
  }

  function renderDuplicateCooperationWarning() {
    const panel = $("#duplicate-cooperation-panel");
    if (!panel) return;
    const matches = findDuplicateCooperationsFromForm();
    panel.hidden = !matches.length;
    if (!matches.length) {
      panel.innerHTML = "";
      return;
    }
    const creatorName = $("#placement-form")?.elements.creator?.value || "这个达人";
    panel.innerHTML = `
      <div class="duplicate-cooperation-head">
        <strong>${escapeHtml(creatorName)} 已合作过相同/相近产品</strong>
        <span>${matches.length} 条历史记录</span>
      </div>
      <div class="duplicate-cooperation-list">
        ${matches.map(({ item }) => `
          <article class="duplicate-cooperation-item">
            <div>
              <strong>${escapeHtml(placementProductName(item))}</strong>
              <span>状态 ${escapeHtml(item.status || "未填")} · 约定 ${escapeHtml(publishDueDate(item) || "未填")} · 实际 ${escapeHtml(item.publishedAt || "未填")}</span>
              <small>${compact(item.likes)}赞 · ${compact(item.saves)}收藏 · ${compact(item.comments)}评论</small>
            </div>
            <button type="button" class="secondary-button small" data-duplicate-placement="${escapeHtml(item.id)}">查看记录</button>
          </article>
        `).join("")}
      </div>
    `;
  }

  function sampleQuantity(item) {
    const quantity = number(item.sampleQuantity || item.productQuantity || 1);
    return quantity > 0 ? quantity : 1;
  }

  function productUnitCost(product) {
    return firstNumber(product?.unitCost, product?.cost, product?.productCost, product?.purchaseCost);
  }

  function productCostLabel(product) {
    const cost = productUnitCost(product);
    return cost ? `${money(cost)} ${product.costSource ? `· ${product.costSource}` : ""}` : "成本未连接";
  }

  function productsCostTotal(products, quantity = 1) {
    return uniqueProducts(products).reduce((sum, product) => sum + productUnitCost(product) * quantity, 0);
  }

  function placementProductCost(item) {
    return PromotionData.costs(item,PromotionData.resolvePlacement(item,productCatalog)).sample ?? 0;
  }

  function placementCostStatus(item) {
    const resolved=PromotionData.resolvePlacement(item,productCatalog),cost=PromotionData.costs(item,resolved);
    if(cost.basis==='snapshot')return {linked:true,complete:!resolved.unresolved.length,missing:!!resolved.unresolved.length,label:'历史已记录成本'};
    if(resolved.unresolved.length)return {linked:!!resolved.products.length,complete:false,missing:true,label:resolved.unresolved.length+' 项商品对应待核'};
    if(cost.sample===null)return {linked:!!resolved.products.length,complete:false,missing:true,label:'订货成本或数量待核'};
    return {linked:true,complete:true,missing:false,label:cost.basis==='none'?'无需寄样':'按订货现成本估算'};
  }

  function placementDate(item) {
    return item.publishedAt || item.agreedPublishAt || item.plannedAt || item.scheduledAt || "";
  }

  function formatChineseDate(value) {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日` : "待确认";
  }

  function shiftDate(value, days) {
    if (!value) return "";
    const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return "";
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function needsDraftReview(item) {
    if (item.requiresDraftReview === "no" || item.requiresDraftReview === false) return false;
    if (item.requiresDraftReview === "yes" || item.requiresDraftReview === true) return true;
    return item.draftStatus !== "无需申请";
  }

  function cooperationBriefData(item) {
    const reviewRequired = needsDraftReview(item);
    const publishDate = item.agreedPublishAt || "";
    return {
      creator: item.creator || "待确认",
      product: placementProductName(item) || "待确认",
      publication: item.publicationFormat || "待确认",
      cover: item.coverExposure === 'yes' ? '需要封面露出' : item.coverExposure === 'no' ? '不要求封面露出' : '待确认',
      conversion: Array.isArray(item.conversionMethods) && item.conversionMethods.length ? item.conversionMethods.join('、') : '待确认',
      cooperation: String(Object.hasOwn(item,'cooperationDetails') ? item.cooperationDetails : item.notes || '').trim() || '请确认具体内容与拍摄要求',
      publishAt: formatChineseDate(publishDate),
      review: reviewRequired ? "需要审核" : "无需审核",
      reviewDeadline: reviewRequired ? formatChineseDate(item.draftDeadline || shiftDate(publishDate, -1)) : "不适用",
      changeNotice: publishDate
        ? `如无法按约定时间发布，请最晚于${formatChineseDate(item.changeNoticeDeadline || shiftDate(publishDate, -7))}告知。`
        : "如无法按约定时间发布，请至少提前一周告知。",
    };
  }

  function cooperationBriefText(item) {
    const brief = cooperationBriefData(item);
    return [
      "合作要求确认",
      `博主账号：${brief.creator}`,
      `合作产品：${brief.product}`,
      `发布内容：${brief.publication}`,
      `封面露出：${brief.cover}`,
      `转化方式：${brief.conversion}`,
      `具体合作内容：${brief.cooperation}`,
      `约定发布时间：${brief.publishAt}`,
      `稿件审核：${brief.review}`,
      `最晚提交审核稿时间：${brief.reviewDeadline}`,
      `发布时间变更：${brief.changeNotice}`,
      "宝宝请确认一下以上的合作内容，特别是时间以及内容～",
    ].join("\n");
  }

  function openCooperationBrief(item) {
    if (!item) return;
    activeBriefPlacementId = item.id || "";
    activeBriefDraft = { ...item };
    const brief = cooperationBriefData(item);
    $("#brief-preview").innerHTML = `
      <div class="brief-creator">
        <span>合作确认单</span>
        <strong>${escapeHtml(brief.creator)}</strong>
      </div>
      <dl class="brief-fields">
        <div><dt>合作产品</dt><dd>${escapeHtml(brief.product)}</dd></div>
        <div><dt>发布内容</dt><dd>${escapeHtml(brief.publication)}</dd></div>
        <div><dt>封面露出</dt><dd>${escapeHtml(brief.cover)}</dd></div>
        <div><dt>转化方式</dt><dd>${escapeHtml(brief.conversion)}</dd></div>
        <div><dt>具体合作内容</dt><dd>${escapeHtml(brief.cooperation)}</dd></div>
        <div><dt>约定发布时间</dt><dd>${escapeHtml(brief.publishAt)}</dd></div>
        <div><dt>稿件审核</dt><dd>${escapeHtml(brief.review)}</dd></div>
        <div><dt>最晚提交审核稿</dt><dd>${escapeHtml(brief.reviewDeadline)}</dd></div>
        <div><dt>发布时间变更</dt><dd>${escapeHtml(brief.changeNotice)}</dd></div>
      </dl>
      <p class="brief-confirmation">宝宝请确认一下以上的合作内容，特别是时间以及内容～</p>
    `;
    $("#brief-dialog").showModal();
  }

  function activeBriefItem() {
    return activeBriefDraft || placements.find((placement) => placement.id === activeBriefPlacementId);
  }

  function placementFormDraft() {
    const form = $("#placement-form");
    if (!form.reportValidity()) return null;
    return formToPlacement(form);
  }

  function openPlacementFormBrief() {
    const item = placementFormDraft();
    if (!item) return;
    openCooperationBrief(item);
  }

  function downloadPlacementFormBriefImage() {
    const item = placementFormDraft();
    if (!item) return;
    downloadCooperationBriefImage(item);
  }

  function canvasLines(context, text, maxWidth) {
    const lines = [];
    String(text || "").split("\n").forEach((paragraph) => {
      let line = "";
      Array.from(paragraph).forEach((char) => {
        const next = line + char;
        if (line && context.measureText(next).width > maxWidth) {
          lines.push(line);
          line = char;
        } else {
          line = next;
        }
      });
      lines.push(line || " ");
    });
    return lines;
  }

  function downloadCooperationBriefImage(item) {
    const brief = cooperationBriefData(item);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const width = 1200;
    const fields = [
      ["博主账号", brief.creator],
      ["合作产品", brief.product],
      ["发布内容", brief.publication],
      ["封面露出", brief.cover],
      ["转化方式", brief.conversion],
      ["具体合作内容", brief.cooperation],
      ["约定发布时间", brief.publishAt],
      ["稿件审核", brief.review],
      ["最晚提交审核稿", brief.reviewDeadline],
      ["发布时间变更", brief.changeNotice],
    ];
    context.font = '36px "PingFang SC", "Microsoft YaHei", sans-serif';
    const measured = fields.map(([label, value]) => ({ label, lines: canvasLines(context, value, 960) }));
    const height = Math.max(1260, 390 + measured.reduce((sum, field) => sum + 82 + field.lines.length * 54, 0));
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = "#f7f4ee";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#123c43";
    context.fillRect(0, 0, width, 220);
    context.fillStyle = "#d5ad67";
    context.font = '700 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    context.fillText("COLLABORATION BRIEF", 80, 78);
    context.fillStyle = "#ffffff";
    context.font = '700 58px "PingFang SC", "Microsoft YaHei", sans-serif';
    context.fillText("合作要求确认", 80, 158);
    let y = 290;
    measured.forEach((field) => {
      context.fillStyle = "#9a6b2f";
      context.font = '700 26px "PingFang SC", "Microsoft YaHei", sans-serif';
      context.fillText(field.label, 80, y);
      y += 54;
      context.fillStyle = "#182235";
      context.font = '36px "PingFang SC", "Microsoft YaHei", sans-serif';
      field.lines.forEach((line) => {
        context.fillText(line, 80, y);
        y += 54;
      });
      y += 28;
      context.strokeStyle = "#ddd4c6";
      context.beginPath();
      context.moveTo(80, y);
      context.lineTo(width - 80, y);
      context.stroke();
      y += 44;
    });
    context.fillStyle = "#17665d";
    context.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    context.fillText("宝宝请确认一下以上的合作内容，特别是时间以及内容～", 80, height - 70);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `合作要求-${String(item.creator || "博主").replace(/[^\u4e00-\u9fffa-zA-Z0-9]+/g, "-")}.png`;
      anchor.click();
      URL.revokeObjectURL(url);
      toast("合作要求图片已生成");
    }, "image/png");
  }

  function creatorEmail(item) {
    const text = [item.email, item.contactAddress, item.wechat].join(" ");
    return String(text).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "";
  }

  function creatorWechat(item) {
    return String(item?.wechat || "").trim();
  }

  function creatorOutreachStatus(item) {
    if (String(item.wechat || "").trim()) return "已加微信";
    return item.outreachStatus || "待建联";
  }

  function canOutreachCreator(item) {
    return Boolean(item && !item.isBlacklisted && !String(item.wechat || "").trim() && creatorOutreachStatus(item) !== "不合适");
  }

  function canEmailOutreachCreator(item) {
    return Boolean(item && !item.isBlacklisted && creatorEmail(item) && creatorOutreachStatus(item) !== "不合适");
  }

  function canOutreachTarget(item) {
    return canOutreachCreator(item) || canEmailOutreachCreator(item);
  }

  function canWechatQueueCreator(item) {
    return Boolean(item && !item.isBlacklisted && creatorWechat(item));
  }

  function canSelectCreator(item) {
    return canOutreachTarget(item) || canWechatQueueCreator(item);
  }

  function creatorCreatedDate(item) {
    const value = String(item?.createdAt || item?.addedAt || "").trim();
    const date = prDate(value);
    if (!date) return "";
    if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
      const timestamp = Date.parse(value);
      return Number.isFinite(timestamp)
        ? new Date(timestamp).toLocaleDateString('en-CA', {timeZone: 'Asia/Shanghai'}) : "";
    }
    return date;
  }

  function creatorCreatedOrder(item) {
    const date = creatorCreatedDate(item);
    if (!date) return 0;
    const value = String(item.createdAt || item.addedAt || "");
    return /T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
      ? Date.parse(value) : Date.parse(date + 'T00:00:00+08:00');
  }

  function creatorEmailSentDate(item) {
    return String(item?.outreachEmailSentAt || "").slice(0, 10);
  }

  function creatorHasSentEmail(item) {
    return Boolean(creatorEmailSentDate(item) || creatorOutreachStatus(item) === "已发出");
  }

  function matchesCreatorAddedFilter(item, filter) {
    const createdAt = creatorCreatedDate(item);
    if (filter === "all") return true;
    if (filter === "no-date") return !createdAt;
    if (!createdAt) return false;
    const age = Math.round((Date.parse(prToday() + 'T00:00:00Z') - Date.parse(createdAt + 'T00:00:00Z')) / 86400000);
    if (filter === "today") return age === 0;
    if (filter === "yesterday") return age === 1;
    if (filter === "7days") return Number.isFinite(age) && age >= 0 && age < 7;
    return true;
  }

  function creatorOutreachSubject(item) {
    return `小红书合作邀约｜${item.name || "博主"}`;
  }

  function creatorOutreachText(item) {
    return [
      `宝宝你好呀，我是${currentUser?.name || "pupuhome商务对接"}。`,
      "",
      "看到你的账号内容风格很适合我们这边的小红书合作，想先和你建联沟通一下～",
      "",
      `博主账号：${item.name || "待确认"}`,
      "合作方向：小红书种草/测评/合集等内容合作，具体产品和形式可以根据你的账号风格沟通确认",
      "",
      "如果你这边方便的话，麻烦回复一下微信或常用联系方式，以及近期可合作档期和报价，我这边再同步具体产品和内容细节～",
    ].join("\n");
  }

  function outreachDialogRows() {
    const addedFilter = $("#outreach-added-filter")?.value || "today";
    const emailFilter = $("#outreach-email-filter")?.value || "unsent-email";
    const statusFilter = $("#outreach-status-filter")?.value || "all";
    return creators
      .filter((item) => activeOutreachCreatorIds.includes(item.id))
      .filter(canOutreachTarget)
      .filter((item) => {
        if (!matchesCreatorAddedFilter(item, addedFilter)) return false;
        const hasEmail = Boolean(creatorEmail(item));
        const hasSent = creatorHasSentEmail(item);
        if (emailFilter === "unsent-email" && (!hasEmail || hasSent)) return false;
        if (emailFilter === "email" && !hasEmail) return false;
        if (emailFilter === "sent" && !hasSent) return false;
        if (statusFilter !== "all" && creatorOutreachStatus(item) !== statusFilter) return false;
        return true;
      });
  }

  function renderOutreachDialog() {
    const items = outreachDialogRows();
    const selectedCount = activeOutreachCreatorIds.length;
    const emailCount = items.filter((item) => creatorEmail(item)).length;
    const sentCount = items.filter(creatorHasSentEmail).length;
    $("#outreach-email-target").textContent = `已选择 ${selectedCount} 位达人，当前筛选 ${items.length} 位`;
    $("#outreach-filter-summary").innerHTML = `
      <span>当前可发邮箱 ${emailCount} 位</span>
      <span>已发过邮件 ${sentCount} 位</span>
      <span>筛选会保留手动勾选的达人范围</span>
    `;
    $("#outreach-preview").innerHTML = items.length ? items.map((item) => {
      const emailSentAt = creatorEmailSentDate(item);
      return `
        <article class="outreach-draft" data-outreach-draft="${escapeHtml(item.id)}">
          <div class="outreach-draft-head">
            <div>
              <span class="eyebrow">DRAFT</span>
              <strong>${escapeHtml(item.name)}</strong>
              <div class="outreach-draft-meta">
                <span>新增：${escapeHtml(creatorCreatedDate(item) || "未记录")}</span>
                <span>邮件：${emailSentAt ? `${item.outreachLastMail?.status === "accepted" ? "已发" : "历史标记，未核实"} ${escapeHtml(emailSentAt)}` : "未发"}</span>
                ${item.outreachEmailSentCount ? `<span>次数：${number(item.outreachEmailSentCount)}</span>` : ""}
              </div>
            </div>
            <span class="pill ${creatorEmail(item) ? "green" : "amber"}">${creatorEmail(item) ? "有邮箱" : "缺邮箱"}</span>
          </div>
          <div class="outreach-editor-grid">
            <label>收件邮箱<input data-outreach-to value="${escapeHtml(creatorEmail(item))}" placeholder="没有邮箱时可先复制正文" /></label>
            <label>邮件标题<input data-outreach-subject value="${escapeHtml(creatorOutreachSubject(item))}" /></label>
            <label class="wide">邮件正文<textarea data-outreach-body rows="8">${escapeHtml(creatorOutreachText(item))}</textarea></label>
          </div>
        </article>
      `;
    }).join("") : `<div class="empty-state">当前筛选下没有可建联达人。可以切换新增时间或邮件状态。</div>`;
  }

  function openCreatorOutreachDialog(rows) {
    const items = rows.filter(canOutreachTarget);
    if (!items.length) {
      toast("请先选择有邮箱或可建联的达人");
      return;
    }
    activeOutreachCreatorIds = items.map((item) => item.id);
    const hasToday = items.some((item) => matchesCreatorAddedFilter(item, "today"));
    $("#outreach-added-filter").value = hasToday ? "today" : "all";
    $("#outreach-email-filter").value = "unsent-email";
    $("#outreach-status-filter").value = "all";
    renderOutreachDialog();
    $("#outreach-dialog").showModal();
    window.OutreachMail?.opened();
  }

  function outreachDraftsFromDialog() {
    return $$("[data-outreach-draft]", $("#outreach-preview")).map((node) => ({
      id: node.dataset.outreachDraft,
      email: $("[data-outreach-to]", node).value.trim(),
      subject: $("[data-outreach-subject]", node).value.trim(),
      body: $("[data-outreach-body]", node).value.trim(),
    }));
  }

  function updateCreatorsFromOutreachDrafts(drafts, status, options = {}) {
    drafts.forEach((draft) => {
      const creator = creators.find((item) => item.id === draft.id);
      if (!creator) return;
      if (draft.email) creator.email = draft.email;
      if (!String(creator.wechat || "").trim() && !["已发出","已回复","已加微信","不合适"].includes(creator.outreachStatus)) creator.outreachStatus = status;
      creator.lastOutreachAt = today();
      if (options.emailSent && draft.email) {
        creator.outreachEmailSentAt = today();
        creator.outreachEmailSentCount = number(creator.outreachEmailSentCount) + 1;
        creator.outreachEmailSubject = draft.subject;
      }
    });
    saveCreators();
    renderCreators();
    if ($("#outreach-dialog")?.open) renderOutreachDialog();
  }

  async function copyOutreachDrafts() {
    const drafts = outreachDraftsFromDialog();
    if (!drafts.length) return;
    const text = drafts.map((draft, index) => [
      `${index + 1}. ${creators.find((item) => item.id === draft.id)?.name || "达人"}`,
      draft.email ? `收件邮箱：${draft.email}` : "收件邮箱：未填写",
      `邮件标题：${draft.subject}`,
      draft.body,
    ].join("\n")).join("\n\n---\n\n");
    updateCreatorsFromOutreachDrafts(drafts, "草稿已生成");
    await copyText(text, "建联草稿已复制");
  }

  function openCreatorMailDrafts() {
    const drafts = outreachDraftsFromDialog();
    const emailDrafts = drafts.filter((draft) => draft.email);
    if (!emailDrafts.length) {
      copyOutreachDrafts();
      return;
    }
    emailDrafts.forEach((draft, index) => {
      const subject = encodeURIComponent(draft.subject);
      const body = encodeURIComponent(draft.body);
      setTimeout(() => {
        window.location.href = `mailto:${draft.email}?subject=${subject}&body=${body}`;
      }, index * 650);
    });
    updateCreatorsFromOutreachDrafts(emailDrafts, "草稿已生成");
    toast(`已准备打开 ${emailDrafts.length} 封草稿，图片请在邮件软件中添加；尚未记录为已发送`);
  }

  function openWechatQueueDialog(rows) {
    const items = rows.filter(canWechatQueueCreator);
    if (!items.length) {
      toast("当前筛选里没有已填写微信号的达人");
      return;
    }
    $("#wechat-target").textContent = `已整理 ${items.length} 位达人，复制后到微信里搜索添加`;
    $("#wechat-preview").innerHTML = items.map((item, index) => `
      <article class="wechat-row" data-wechat-row="${escapeHtml(item.id)}">
        <span>${index + 1}</span>
        <div>
          <strong>${escapeHtml(item.name)}</strong>
          <small>${escapeHtml(item.creatorType || "未分类")} · ${escapeHtml(item.fansText || compact(item.fanCount))}</small>
        </div>
        <code>${escapeHtml(creatorWechat(item))}</code>
        <button type="button" class="secondary-button small" data-copy-wechat="${escapeHtml(item.id)}">复制</button>
      </article>
    `).join("");
    $("#wechat-dialog").showModal();
  }

  function wechatQueueText() {
    return $$("[data-wechat-row]", $("#wechat-preview")).map((node, index) => {
      const item = creators.find((creator) => creator.id === node.dataset.wechatRow);
      return item ? `${index + 1}. ${item.name}｜${creatorWechat(item)}` : "";
    }).filter(Boolean).join("\n");
  }

  async function copyWechatQueue() {
    const text = wechatQueueText();
    if (!text) return;
    await copyText(text, "微信待添加清单已复制");
  }

  async function copyText(text, successMessage) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const input = document.createElement("textarea");
      input.value = text;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.left = "-9999px";
      document.body.append(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    toast(successMessage);
  }

  function normalizeCreator(input) {
    const fanCount = number(input.fanCount) || fanCountFromText(input.fansText);
    return {
      id: input.id || creatorId(input.name),
      name: String(input.name || input.creator || "").trim(),
      profileLink: input.profileLink || input.creatorProfile || "",
      creatorType: String(input.creatorType || "").trim() || "未分类",
      tier: creatorTierByFans(fanCount),
      fansText: input.fansText || (fanCount ? String(fanCount) : ""),
      fanCount,
      email: input.email || "",
      wechat: input.wechat || "",
      contactAddress: input.contactAddress || "",
      outreachStatus: input.wechat ? "已加微信" : (input.outreachStatus || "待建联"),
      lastOutreachAt: input.lastOutreachAt || "",
      outreachNote: input.outreachNote || "",
      createdAt: input.createdAt || input.addedAt || "",
      updatedAt: input.updatedAt || "",
      cooperationCount: number(input.cooperationCount),
      placementIds: Array.isArray(input.placementIds) ? input.placementIds : [],
      isBlacklisted: Boolean(input.isBlacklisted),
      blacklistReason: input.blacklistReason || "",
      lastProduct: input.lastProduct || "",
      collaboratedProductsManual: input.collaboratedProductsManual || input.collaboratedProducts || input.cooperatedProducts || "",
      creatorTags: creatorTagList(input.creatorTags || input.tags || input.creatorTagsText || input.labels || input.tagText || ""),
      lastCooperationAt: input.lastCooperationAt || "",
      source: input.source || "手动/投放台账",
    };
  }

  function upsertCreator(nextCreator, options = {}) {
    const normalized = normalizeCreator(nextCreator);
    if (!normalized.name) return;
    const key = creatorKey(normalized.name);
    const index = creators.findIndex((item) => creatorKey(item.name) === key);
    const placementId = options.placementId || "";
    if (index < 0) {
      creators.push({
        ...normalized,
        placementIds: placementId ? [placementId] : normalized.placementIds,
        cooperationCount: options.increment ? Math.max(1, normalized.cooperationCount) : normalized.cooperationCount,
      });
      return;
    }
    const current = normalizeCreator(creators[index]);
    const alreadyCounted = placementId && current.placementIds.includes(placementId);
    const placementIds = placementId && !alreadyCounted ? [...current.placementIds, placementId] : current.placementIds;
    const fanCount = Math.max(current.fanCount, normalized.fanCount);
    creators[index] = {
      ...creators[index],
      ...current,
      ...normalized,
      id: current.id,
      fanCount,
      fansText: normalized.fanCount >= current.fanCount ? normalized.fansText || current.fansText : current.fansText,
      tier: creatorTierByFans(fanCount),
      creatorType: current.creatorType !== "未分类" ? current.creatorType : normalized.creatorType,
      placementIds,
      cooperationCount: Math.max(current.cooperationCount, normalized.cooperationCount) + (options.increment && !alreadyCounted ? 1 : 0),
      lastProduct: normalized.lastProduct || current.lastProduct,
      lastCooperationAt: normalized.lastCooperationAt || current.lastCooperationAt,
      wechat: current.wechat || normalized.wechat,
      email: current.email || normalized.email,
      contactAddress: current.contactAddress || normalized.contactAddress,
      profileLink: current.profileLink || normalized.profileLink,
      outreachStatus: current.wechat || normalized.wechat ? "已加微信" : (current.outreachStatus || normalized.outreachStatus),
      lastOutreachAt: current.lastOutreachAt || normalized.lastOutreachAt,
      outreachNote: current.outreachNote || normalized.outreachNote,
      createdAt: current.createdAt || normalized.createdAt,
      updatedAt: normalized.updatedAt || current.updatedAt,
      isBlacklisted: current.isBlacklisted || normalized.isBlacklisted,
      blacklistReason: current.blacklistReason || normalized.blacklistReason,
      collaboratedProductsManual: current.collaboratedProductsManual || normalized.collaboratedProductsManual,
      creatorTags: creatorTagList([...creatorTagList(current.creatorTags), ...creatorTagList(normalized.creatorTags)]),
    };
  }

  function syncCreatorsFromPlacements(options = {}) {
    (options.rows || placements).forEach((item) => {
      upsertCreator({
        name: item.creator,
        profileLink: item.creatorProfile || "",
        creatorType: item.creatorLibraryType || "未分类",
        fansText: item.creatorFansText || "",
        fanCount: fanCountFromText(item.creatorFansText),
        wechat: item.contactMethod?.includes("微信") ? item.contactMethod : "",
        contactAddress: "",
        cooperationCount: 0,
        lastProduct: item.product,
        collaboratedProductsManual: "",
        lastCooperationAt: item.publishedAt || item.agreedPublishAt || item.plannedAt || "",
      }, { increment: true, placementId: item.id });
    });
    saveCreators(options);
  }

  async function loadSeedCreators(force = false) {
    try {
      const existingSeedRows = creators.filter((item) => item.source === CREATORS_SEED_SOURCE).length;
      if (!force && existingSeedRows >= MIN_SEED_CREATOR_ROWS) return;
      const response = await fetch(CREATORS_SEED_URL, { cache: "no-store", signal:AbortSignal.timeout(20000) });
      if (!response.ok) return;
      const seed = await response.json();
      if (!Array.isArray(seed)) return;
      seed.forEach((item) => upsertCreator(item));
      syncCreatorsFromPlacements();
      saveCreators();
      renderAll();
    } catch {
      // Seed loading is optional; manual and CSV data still work.
    }
  }

  function calc(item) {
    const spend = number(item.fee) + number(item.extraCost);
    const interactions = number(item.likes) + number(item.saves) + number(item.comments) + number(item.shares);
    const interactionRate = number(item.clicks) ? interactions / number(item.clicks) : NaN;
    const clickRate = number(item.exposure) ? number(item.clicks) / number(item.exposure) : NaN;
    const cpm = number(item.exposure) ? spend / number(item.exposure) * 1000 : NaN;
    const cpe = interactions ? spend / interactions : NaN;
    const cpl = number(item.leads) ? spend / number(item.leads) : NaN;
    const roas = spend ? number(item.gmv) / spend : NaN;
    const roiLabel = feedbackType(item, { interactionRate, cpm, roas, spend });
    return { spend, interactions, interactionRate, clickRate, cpm, cpe, cpl, roas, roiLabel };
  }

  function feedbackType(item) {
    if (item.status !== "已发布") return "optimize";
    const review = prReview(item);
    if (!review.qualifies && review.key !== "below") return "pending-data";
    if (review.key === "below") return "pause";
    if (number(item.likes) >= 500 || number(item.saves) >= 200 || number(item.comments) >= 50) return "scale";
    return "optimize";
  }

  function feedbackLabel(type) {
    if (type === "scale") return "可加投";
    if (type === "pause") return "暂停观察";
    if (type === "pending-data") return "待填数据";
    return "需优化";
  }

  function feedbackClass(type) {
    if (type === "scale") return "";
    if (type === "pause") return "coral";
    if (type === "pending-data") return "blue";
    return "amber";
  }

  function feedbackReason(item) {
    if (item.status !== "已发布") return "还未进入完整数据期，先盯排期、脚本卖点和发布时间。";
    const review = prReview(item);
    if (!review.qualifies && review.key !== "below") return prDay7Label(item);
    if (review.key === "below") return `7天数据 ${compact(review.day7.likes)} 赞，未达200赞，复查选人和内容方向。`;
    if (number(item.likes) >= 500 || number(item.saves) >= 200 || number(item.comments) >= 50) {
      return `${compact(item.likes)}赞 · ${compact(item.saves)}收藏 · ${compact(item.comments)}评论，互动表现较好。`;
    }
    return "互动数据中段，建议优化标题、首图和内容卖点。";
  }

  function hasPlacementPerformanceData(item) {
    return Boolean(item.performanceReviewedAt) || [item.likes, item.saves, item.comments].some((value) => number(value) > 0);
  }

  function prToday() {
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const field = name => parts.find(p=>p.type===name).value;
    return `${field('year')}-${field('month')}-${field('day')}`;
  }

  function prDate(value) {
    const text = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
    const date = new Date(text + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : '';
  }

  function prCycle(value) {
    const date = prDate(value);
    if (!date) return '';
    const [year, month, day] = date.split('-').map(Number);
    return new Date(Date.UTC(year, month - (day < 17 ? 2 : 1), 17)).toISOString().slice(0, 7);
  }

  function prCycleLabel(cycle) {
    if (cycle === 'all') return '全部发布周期';
    if (cycle === 'undated') return '统计日期待核';
    if (!/^\d{4}-\d{2}$/.test(cycle)) return '周期待核';
    const [year, month] = cycle.split('-').map(Number);
    const end = new Date(Date.UTC(year, month, 16)).toISOString().slice(0, 10);
    return `${cycle}-17 至 ${end}`;
  }

  function prPublished(item) {
    return item.status === '已发布';
  }

  function ledgerPeriodKey(item) {
    return ledgerPeriodMode === 'month' ? prDate(item.publishedAt).slice(0, 7) : prReview(item).cycle;
  }

  function ledgerPeriodLabel(value) {
    if (ledgerPeriodMode !== 'month') return prCycleLabel(value);
    if (value === 'all') return '全部月份';
    if (value === 'undated' || !/^\d{4}-\d{2}$/.test(value)) return '发布日期待核';
    const [year, month] = value.split('-').map(Number);
    const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return `${value}-01 至 ${end}`;
  }

  function ledgerPeriodOptions() {
    const recorded = placements.filter(prPublished).map(ledgerPeriodKey).filter(Boolean);
    const current = ledgerPeriodMode === 'month' ? prToday().slice(0, 7) : prCycle(prToday());
    const selected = /^\d{4}-\d{2}$/.test(ledgerPeriod) ? [ledgerPeriod] : [];
    const anchors = ['2026-01', '2028-12', current, ...recorded, ...selected].sort();
    const [firstYear, firstMonth] = anchors[0].split('-').map(Number);
    const [lastYear, lastMonth] = anchors.at(-1).split('-').map(Number);
    const months = [];
    for (let index = firstYear * 12 + firstMonth - 1; index <= lastYear * 12 + lastMonth - 1; index++) {
      months.push(`${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`);
    }
    return [{value:'all',label:ledgerPeriodLabel('all')}, ...months.reverse().map(value=>({value,label:ledgerPeriodLabel(value)})), {value:'undated',label:ledgerPeriodLabel('undated')}];
  }

  function setLedgerPeriodMode(mode) {
    ledgerPeriodMode = mode === 'month' ? 'month' : 'cycle';
    renderPeriodControls();
    renderTable();
  }

  function prAge(item) {
    const date = prDate(item.publishedAt);
    return date ? Math.round((Date.parse(prToday()+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000) : NaN;
  }

  function prMetric(value) {
    return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isSafeInteger(Number(value)) && Number(value) >= 0;
  }

  function prReviewDate(value) {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return prDate(value);
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const field = name => parts.find(p=>p.type===name).value;
    return `${field('year')}-${field('month')}-${field('day')}`;
  }

  function prDay7Data(item) {
    const publishedAt=prDate(item.publishedAt);
    if (!publishedAt) return null;
    const snapshot=item.prDay7Review;
    if (snapshot && snapshot.publishedAt !== publishedAt) return null;
    const recordedAt=prReviewDate(snapshot?.recordedAt || item.performanceReviewedAt);
    if (!recordedAt || recordedAt>prToday() || (Date.parse(recordedAt)-Date.parse(publishedAt))/86400000<7) return null;
    const values=snapshot || item;
    if (![values.likes,values.saves,values.comments].every(prMetric)) return null;
    return {likes:Number(values.likes),saves:Number(values.saves),comments:Number(values.comments),recordedAt};
  }

  function prQualification(item) {
    const publishedAt=prDate(item.publishedAt), snapshot=item.prQualifiedReview;
    if (!publishedAt || snapshot && snapshot.publishedAt !== publishedAt) return null;
    const values=snapshot || item;
    const recordedAt=prReviewDate(snapshot?.recordedAt || item.performanceReviewedAt);
    if (!prMetric(values.likes) || Number(values.likes)<200 || !recordedAt || recordedAt<publishedAt || recordedAt>prToday()) return null;
    return {publishedAt,recordedAt,likes:Number(values.likes)};
  }

  function prReview(item) {
    const date=prDate(item.publishedAt),age=prAge(item),day7=prDay7Data(item),qualification=prQualification(item);
    if (!date || age<0) return {key:'check',label:'日期待核',cycle:'',qualifies:false,age,day7:null};
    const qualifies=Boolean(qualification)||(prMetric(item.likes)&&Number(item.likes)>=200)||Boolean(day7&&day7.likes>=200);
    // Keep the first qualifying observation in its cycle. Later day-7 follow-up is not a second task.
    const qualifiedDate=qualification?.recordedAt || (day7?.likes>=200 ? day7.recordedAt : '');
    const day7DueAt=new Date(Date.parse(date+'T00:00:00Z')+7*86400000).toISOString().slice(0,10);
    const cycle=prCycle(qualifies ? qualifiedDate : day7?.recordedAt || day7DueAt);
    const key=qualifies?'qualified':age<7?'watching':day7?'below':'missing';
    const label={qualified:'达标 · ≥200 赞',watching:'观察中 · 未满7天',below:'7天数据未达标',missing:'7天数据待补'}[key];
    return {key,label,cycle,qualifies,age,day7,qualifiedDate,day7DueAt};
  }

  function prCycleNote(item) {
    const review=prReview(item);
    if (!review.cycle) return review.qualifies?'达标日期待核，请补录数据日期':'请补齐正确的发布日期';
    if (review.qualifies) return `${review.qualifiedDate} 达标，7天补录不重复计任务`;
    if (review.day7) return `${review.day7.recordedAt} 的7天数据`;
    return `${review.day7DueAt} 满7天；提前满200赞按达标日计入`;
  }

  function prDay7Label(item) {
    const review=prReview(item);
    if(review.key==='check')return '请先补齐正确的发布日期';
    if(review.age<7)return `未满7天 · 还差${7-review.age}天，届时仍需补填`;
    return review.day7?`7天数据已填 · ${review.day7.recordedAt}`:'已满7天 · 必须补填7天数据';
  }

  function prUniqueRows(rows) {
    const seen = new Set();
    return rows.filter(item => {
      // A cooperation containing multiple products is still one published record.
      const key = item.id;
      if (!key) return true;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
  }

  function renderPrSummary(rows) {
    const target = $('#pr-summary');
    if (!target) return;
    const unique = prUniqueRows(rows), reviews = unique.map(prReview);
    const qualified = reviews.filter(r => r.qualifies).length;
    const pending = reviews.filter(r => r.age>=7 && !r.day7).length;
    const check = reviews.filter(r => !r.cycle).length;
    const owners = new Map();
    unique.forEach(item => {
      const key = item.ownerUserId || item.owner || '负责人待补';
      const group = owners.get(key) || { name: item.owner || '负责人待补', total: 0, qualified: 0 };
      group.total++; if (prReview(item).qualifies) group.qualified++; owners.set(key, group);
    });
    target.innerHTML = `<div class="pr-summary-heading"><strong>${escapeHtml(ledgerPeriodLabel(ledgerPeriod))}</strong><span>${ledgerPeriodMode === 'month' ? '按实际发布日期查看自然月 1 日至月底；每条记录的 PR 达标周期保持不变。' : '每月 17 日至次月 16 日；满200赞按达标日计任务，未满200赞按7天审核归属。'}</span></div>
      <div class="pr-summary-cards">${[['已发布',unique.length],['已达标 ≥200赞',qualified],['7天数据未达标',reviews.filter(r=>r.key==='below').length],['未满7天',reviews.filter(r=>r.age>=0&&r.age<7).length],['7天数据待补',pending],['日期待核',check]].map(([label,count])=>`<div><span>${label}</span><strong>${count}</strong></div>`).join('')}</div>
      <div class="pr-owner-summary">${[...owners.values()].map(o=>`<span>${escapeHtml(o.name)}：${o.qualified} 条达标 / ${o.total} 条已发布</span>`).join('')}</div>
      <small>手动录入后自动统计：达到 200 赞立即达标；未达 200 赞以 7 天数据判断。16日截止前达标计本周期，否则转入下周期审核。提前达标仍须补填 7 天数据；“未满7天／待补”可与达标重叠，不重复计合作数。</small>`;
  }

  function isDay7ReviewDue(item) {
    return prPublished(item) && prAge(item)>=7 && !prDay7Data(item);
  }

  function isPublishedWaitingForDay7(item) {
    const age=prAge(item);
    return prPublished(item) && age>=0 && age<7;
  }

  function publishDueDate(item) {
    return item.agreedPublishAt || "";
  }

  function publishDelayDays(item) {
    if (String(item.publishedAt || "").trim() || item.status === "已发布") return NaN;
    const dueDate = prDate(publishDueDate(item));
    const delayedDays = dueDate ? Math.round((Date.parse(prToday() + 'T00:00:00Z') - Date.parse(dueDate + 'T00:00:00Z')) / 86400000) : NaN;
    return Number.isFinite(delayedDays) && delayedDays >= 0 ? delayedDays : NaN;
  }

  function publishDelayLevel(days) {
    if (!Number.isFinite(days)) return null;
    if (days >= 10) return { key: "delay10", label: "发布拖延10天以上", tone: "coral", rank: 3, note: `拖延${days}天` };
    if (days >= 5) return { key: "delay5", label: "发布拖延达5天", tone: "amber", rank: 2, note: `拖延${days}天` };
    return { key: "overdue", label: "约定时间未发布", tone: "blue", rank: 1, note: days ? `拖延${days}天` : "今天到期" };
  }

  function sampleTrackingNumber(item) {
    return String(item?.sampleTrackingNumber || item?.trackingNumber || item?.shippingTrackingNumber || item?.expressNo || item?.logisticsNo || "").trim();
  }

  function needsSampleShipment(item) {
    if (String(item.publishedAt || "").trim() || ["已发布", "已签收", "脚本已确认", "等待发布"].includes(item.status)) return false;
    if (["已签收", "无需寄样", "已寄样", "寄样中"].includes(item.sampleStatus)) return false;
    return item.status === "待寄样" || (item.status !== "待建联" && ["待寄样", "未寄样"].includes(item.sampleStatus));
  }

  function isWaitingForPublication(item) {
    if (String(item.publishedAt || "").trim() || item.status === "已发布") return false;
    if (Number.isFinite(publishDelayDays(item))) return false;
    if (needsSampleShipment(item)) return false;
    if (["已寄样", "已签收", "脚本已确认", "等待发布"].includes(item.status)) return true;
    return Boolean(publishDueDate(item) && ["已寄样", "寄样中", "已签收", "无需寄样"].includes(item.sampleStatus));
  }

  function placementInformationIssue(item) {
    const date = String(item.publishedAt || "").trim();
    if (date && !Number.isFinite(Date.parse(date))) return "实际发布时间格式异常，请核对";
    const businessToday = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
    if (date && date.slice(0, 10) > businessToday) return `实际发布时间 ${date.slice(0, 10)} 晚于今天，请核对是否误填为计划日期`;
    if (item.status === "已发布" && !date) return "状态为已发布，但实际发布时间未填写";
    return "";
  }

  function followupTask(item) {
    const informationIssue = placementInformationIssue(item);
    if (informationIssue) return { priority: "高", rank: priorityRank["高"], kind: "information-check", reason: informationIssue, action: "打开记录核对日期和状态；原记录已保留。", warnings: [] };
    if (item.status === "待建联" && !String(item.publishedAt || "").trim() && !sampleTrackingNumber(item) && !["已寄样", "寄样中", "已签收", "无需寄样"].includes(item.sampleStatus)) {
      return { priority: "中", rank: priorityRank["中"], kind: "pending-contact", reason: "已登记合作，尚待联系博主并确认合作。", action: "打开记录补充合作内容，确认后再推进寄样。", warnings: [] };
    }
    const itemProgress = progress(item.deliverableProgress);
    const deliveredDays = daysSince(item.sampleDeliveredAt);
    const contactDays = daysSince(item.lastContactAt);
    const daysToPublish = Number.isFinite(daysSince(item.agreedPublishAt)) ? -daysSince(item.agreedPublishAt) : NaN;
    const draftDone = item.status === "脚本已确认" || Boolean(item.draftSubmittedAt) || ["已申请", "已通过", "无需申请"].includes(item.draftStatus);
    const draftDueMissed = Number.isFinite(daysToPublish) && daysToPublish <= 2 && daysToPublish >= 0 && !draftDone;
    const notes = [item.notes, item.creatorResponse].join(" ");
    const publishedDays = prAge(item);
    const day7ReviewDue = isDay7ReviewDue(item);
    const delayedDays = publishDelayDays(item);
    const delayLevel = publishDelayLevel(delayedDays);
    const dueDate = publishDueDate(item);
    const warnings = [];
    if (item.sampleStatus === "已签收" && itemProgress.done === 0 && deliveredDays >= 7) warnings.push("样品签收超过7天仍未发布");
    if (delayLevel) warnings.push(`${delayLevel.label}：${delayLevel.note}`);
    if (draftDueMissed) warnings.push("距约定发布日期不足2天，稿件申请仍未完成");
    if (number(item.followUpCount) >= 2 && itemProgress.done < itemProgress.required && !String(item.creatorResponse || "").includes("已确认")) warnings.push("已跟进2次以上仍未完成");
    if (itemProgress.done > 0 && itemProgress.done < itemProgress.required && prAge(item) >= 5) warnings.push("首篇发布超过5天仍缺剩余内容");
    if (/失联|不回复|无回复|不愿|不配合|拒绝|拖/i.test(notes)) warnings.push("备注中出现长期无回复或配合风险");

    if (needsSampleShipment(item)) {
      return {
        priority: "高",
        rank: priorityRank["高"],
        kind: "sample-shipping",
        reason: "当前状态是待寄样，尚未填写快递单号。",
        action: "尽快寄样，并在这里填写快递单号；填写后会自动变成已寄样。",
        warnings,
      };
    }

    if (delayLevel) {
      return {
        priority: "最高",
        rank: priorityRank["最高"],
        kind: "publish-overdue",
        delayLevel,
        delayDays: delayedDays,
        reason: `${delayLevel.label}：约定发布日期是${dueDate}，目前仍未填写实际发布时间。`,
        action: delayedDays >= 10
          ? "严重拖延，优先确认是否还能发布，必要时暂停后续合作。"
          : delayedDays >= 5
            ? "已拖延5天以上，催确认最终发布时间，并标记风险。"
            : "约定时间已到，确认今天是否发布或重新约定时间。",
        warnings,
      };
    }

    if (item.status === "脚本已确认" && !String(item.publishedAt || "").trim()) {
      return {
        priority: "中",
        rank: priorityRank["中"],
        kind: "script-confirmed",
        reason: "脚本内容已确认，待博主按约定安排发布。",
        action: dueDate ? `约定发布时间是${dueDate}，到期仍未发布会进入发布提醒。` : "请编辑记录补充约定发布时间。",
        warnings,
      };
    }

    if (isWaitingForPublication(item)) {
      const due = publishDueDate(item);
      const daysUntil = Number.isFinite(daysSince(due)) ? -daysSince(due) : NaN;
      return {
        priority: "中",
        rank: priorityRank["中"],
        kind: "waiting-publish",
        reason: due
          ? Number.isFinite(daysUntil) && daysUntil >= 0
            ? `等待发布，距离约定发布时间还有${daysUntil}天。`
            : `等待发布，约定发布时间是${due}。`
          : "等待发布，尚未填写约定发布时间。",
        action: "集中观察排期，到约定日期仍未发布会自动转到发布时间提醒。",
        warnings,
      };
    }

    if (day7ReviewDue) {
      return {
        priority: "最高",
        rank: priorityRank["最高"],
        kind: "day7-review",
        reason: `已发布${publishedDays}天，7天数据仍需补填${prReview(item).qualifies ? "（已提前达标）" : ""}。`,
        action: item.url ? "打开笔记，填写点赞、收藏、评论。" : "先补充笔记链接，再填写点赞、收藏、评论。",
        warnings,
      };
    }
    if (isPublishedWaitingForDay7(item)) {
      const remainingDays = Math.max(0, 7 - publishedDays);
      return {
        priority: "低",
        rank: priorityRank["低"],
        kind: "published-waiting",
        reason: `已发布${publishedDays}天，未到7天数据统计期。`,
        action: remainingDays ? `还有${remainingDays}天到7天，先放在跟进任务里观察。` : "今天进入7天统计期，可准备补录数据。",
        warnings,
      };
    }
    if (item.status === "已发布" || itemProgress.done >= itemProgress.required) {
      return { priority: "暂无", rank: priorityRank["暂无"], reason: "已发布，无需今日跟进。", action: "归档观察", warnings };
    }
    if (draftDueMissed) {
      return { priority: "最高", rank: priorityRank["最高"], reason: `约定发布日期是${item.agreedPublishAt}，稿件需提前3天申请，目前仍未完成。`, action: "提醒稿件申请，并同步确认最终发布时间", warnings };
    }
    if (item.sampleStatus === "已签收" && itemProgress.done === 0 && deliveredDays >= 2) {
      return { priority: "最高", rank: priorityRank["最高"], reason: `样品已签收${deliveredDays}天，内容进度仍是 ${itemProgress.label}。`, action: "发送首次催拍，提醒脚本卖点和发布时间", warnings };
    }
    if (itemProgress.done > 0 && itemProgress.done < itemProgress.required) {
      return { priority: "高", rank: priorityRank["高"], reason: `已发布 ${itemProgress.label}，还有剩余内容未交付。`, action: "催剩余笔记/视频，并确认发布时间", warnings };
    }
    if (item.status === "等待发布" && contactDays >= 1 && itemProgress.done < itemProgress.required) {
      return { priority: "中", rank: priorityRank["中"], reason: `上次跟进已过${contactDays}天，对方还未完成交付。`, action: "发送第二次跟进，确认卡点", warnings };
    }
    if (item.status === "待建联" && contactDays >= 2) {
      return { priority: "低", rank: priorityRank["低"], reason: `建联后${contactDays}天未推进，样品状态为${item.sampleStatus || "未填写"}。`, action: "轻提醒合作意向，或换下一批达人", warnings };
    }
    return { priority: "暂无", rank: priorityRank["暂无"], reason: "暂未触发今日跟进规则。", action: "保持观察", warnings };
  }

  function followupTasks() {
    return scopedPlacements()
      .map((item) => ({ ...item, task: followupTask(item) }))
      .sort((a, b) => (
        Number(b.task.kind === "publish-overdue") - Number(a.task.kind === "publish-overdue") ||
        number(b.task.delayLevel?.rank) - number(a.task.delayLevel?.rank) ||
        number(b.task.delayDays) - number(a.task.delayDays) ||
        Number(b.task.kind === "day7-review") - Number(a.task.kind === "day7-review") ||
        a.task.rank - b.task.rank ||
        (daysSince(b.sampleDeliveredAt) || 0) - (daysSince(a.sampleDeliveredAt) || 0)
      ));
  }

  function productNames() {
    return Array.from(new Set(placements.flatMap(productNamesForPlacement)));
  }

  function productTextList(value) {
    if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
    return productSegments(value).filter(Boolean);
  }

  function productKeysForCatalogProduct(product) {
    if (!product) return [];
    return [product?.id, product?.code, product?.name, productOptionLabel(product)].map(productLookupKey).filter(Boolean);
  }

  function productTextFromSelection(selectedProducts = [], manualSegments = []) {
    const names = [...selectedProducts.filter(Boolean).map((product) => product.name), ...manualSegments].map((item) => String(item || "").trim()).filter(Boolean);
    const seen = new Set();
    return names.filter((name) => {
      const key = productLookupKey(name);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).join("、");
  }

  function manualProductSegmentsFromText(value, selectedProducts = []) {
    const selectedKeys = new Set(selectedProducts.flatMap(productKeysForCatalogProduct));
    const seen = new Set();
    return productTextList(value).filter((segment) => {
      const key = productLookupKey(segment);
      if (!key || seen.has(key) || selectedKeys.has(key)) return false;
      const matched = findCatalogProduct(segment);
      if (matched && productKeysForCatalogProduct(matched).some((itemKey) => selectedKeys.has(itemKey))) return false;
      seen.add(key);
      return true;
    });
  }

  function productNamesForPlacement(item) {
    const resolved=PromotionData.resolvePlacement(item,productCatalog);
    return [...resolved.products.map(p=>p.name),...resolved.unresolved];
  }

  function creatorTagList(value) {
    const raw = Array.isArray(value) ? value : String(value || "").split(/[、,，+;；\n\r\s]+/);
    return Array.from(new Set(raw.map((item) => String(item || "").trim()).filter(Boolean)));
  }

  function creatorPlacementProducts(creatorName) {
    return placements
      .filter((item) => creatorKey(item.creator) === creatorKey(creatorName))
      .flatMap(productNamesForPlacement);
  }

  function creatorManualProducts(item) {
    return productTextList(item?.collaboratedProductsManual || item?.collaboratedProducts || item?.cooperatedProducts || "");
  }

  function creatorCooperatedProducts(item) {
    return Array.from(new Set([...creatorPlacementProducts(item?.name), ...creatorManualProducts(item)]));
  }

  function creatorDelayTag(item) {
    const delays = placements
      .filter((placement) => creatorKey(placement.creator) === creatorKey(item?.name))
      .map(publishDelayDays)
      .filter(Number.isFinite);
    if (!delays.length) return null;
    return publishDelayLevel(Math.max(...delays));
  }

  function creatorTypeOptions() {
    return Array.from(new Set([...creatorTypes, ...customCreatorTypes, ...creators.map((item) => item.creatorType).filter(Boolean)]));
  }

  function placementHasProduct(item, productName) {
    const key = productLookupKey(productName);
    return productNamesForPlacement(item).some((name) => productLookupKey(name) === key);
  }

  function scopedPlacements() {
    if (boardRecordIds) return placements.filter(item=>boardRecordIds.has(item.id));
    if (selectedProduct === "all") return placements;
    return placements.filter((item) => placementHasProduct(item, selectedProduct));
  }

  function periodLabel(period) {
    if (period === "unpublished") return "未发布 / 待排期";
    if (/^\d{4}$/.test(period)) return `${period}年全年`;
    const [year, month] = String(period).split("-");
    return year && month ? `${year}年${month}月` : "当前周期";
  }

  function placementsForPeriod(period) {
    if (period === "unpublished") return placements.filter((item) => !String(item.publishedAt || "").trim());
    return placements.filter((item) => {
      const publishedAt = String(item.publishedAt || "").slice(0, 10);
      if (!publishedAt) return false;
      return /^\d{4}$/.test(period) ? publishedAt.startsWith(`${period}-`) : publishedAt.slice(0, 7) === period;
    });
  }

  function cooperationRecordDate(item) {
    return [item.createdAt, item.sampleDeliveredAt, item.agreedPublishAt, item.publishedAt, item.updatedAt]
      .map((value) => String(value || "").slice(0, 10))
      .find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) || "";
  }

  function placementsForCooperationPeriod(period) {
    const rows = placements.filter((item) => productNamesForPlacement(item).length);
    if (period === "unpublished") return rows.filter((item) => !String(item.publishedAt || "").trim());
    return rows.filter((item) => dateMatchesPeriod(cooperationRecordDate(item), period));
  }

  function dateMatchesPeriod(date, period) {
    const value = String(date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    return /^\d{4}$/.test(period) ? value.startsWith(`${period}-`) : value.slice(0, 7) === period;
  }

  function placementBudgetDate(item) {
    return [item.createdAt, item.sampleDeliveredAt, item.agreedPublishAt, item.publishedAt, item.updatedAt]
      .map((value) => String(value || "").slice(0, 10))
      .find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) || "";
  }

  function placementsForBudgetPeriod(period) {
    if (!/^\d{4}(-\d{2})?$/.test(period)) return [];
    return placements.filter((item) => {
      if (!number(item.fee) && !number(item.extraCost) && !cooperationStarted(item)) return false;
      return dateMatchesPeriod(placementBudgetDate(item), period);
    });
  }

  function budgetMonthsForPeriod(period) {
    if (/^\d{4}$/.test(period)) {
      return Array.from({ length: 12 }, (_, index) => `${period}-${String(index + 1).padStart(2, "0")}`);
    }
    return /^\d{4}-\d{2}$/.test(period) ? [period] : [];
  }

  function budgetForPeriod(period) {
    return budgetMonthsForPeriod(period).reduce((sum, month) => sum + number(monthlyBudgets[month]), 0);
  }

  function periodFinanceSummary(period) {
    const rows = placementsForBudgetPeriod(period);
    const paidCooperation = rows.reduce((sum, item) => sum + number(item.fee), 0);
    const fulfillmentCost = rows.reduce((sum, item) => sum + number(item.extraCost), 0);
    const productCost = rows.reduce((sum, item) => sum + placementProductCost(item), 0);
    const orders = rows.reduce((sum, item) => sum + number(item.orders), 0);
    const gmv = rows.reduce((sum, item) => sum + number(item.gmv), 0);
    const budget = budgetForPeriod(period);
    const linkedProducts = rows.filter((item) => placementCostStatus(item).linked).length;
    const missingCost = rows.filter((item) => placementCostStatus(item).missing).length;
    const paidCount = rows.filter((item) => number(item.fee) > 0).length;
    const totalCost = paidCooperation + fulfillmentCost + productCost;
    return {
      rows,
      budget,
      paidCooperation,
      paidCount,
      remaining: budget - paidCooperation,
      budgetRate: budget ? paidCooperation / budget : 0,
      fulfillmentCost,
      productCost,
      totalCost,
      orders,
      gmv,
      linkedProducts,
      missingCost,
      roas: totalCost ? gmv / totalCost : NaN,
    };
  }

  function filterSelectedProduct(rows) {
    if(boardRecordIds)return rows.filter(row=>boardRecordIds.has(row.id));
    if (selectedProduct === "all") return rows;
    return rows.filter((item) => placementHasProduct(item, selectedProduct));
  }

  function overviewPlacements() {
    return filterSelectedProduct(placementsForPeriod(overviewPeriod));
  }

  function cooperationStarted(item) {
    if (item.status === "待建联") return false;
    if (sampleTrackingNumber(item)) return true;
    if (["已寄样", "寄样中", "已签收"].includes(item.sampleStatus)) return true;
    return ["待寄样", "已寄样", "已签收", "脚本已确认", "等待发布", "已发布"].includes(item.status);
  }

  function cooperationStartedAt(item) {
    return [item.createdAt, item.sampleDeliveredAt, item.plannedAt, item.agreedPublishAt, item.publishedAt, item.updatedAt]
      .map((value) => String(value || "").slice(0, 10))
      .find((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) || "";
  }

  function monthlyStartedPlacements(period) {
    if (!/^\d{4}(-\d{2})?$/.test(period)) return [];
    return placements.filter((item) => cooperationStarted(item) && dateMatchesPeriod(cooperationStartedAt(item), period));
  }

  function productsForBoardRow(item) {
    const products = productNamesForPlacement(item).map((name) => findCatalogProduct(name) || { name });
    const seen = new Set();
    return products.filter((product) => {
      const name = String(product?.name || "").trim();
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }

  function productBoardGroups(rows) {
    const groups = new Map();
    rows.forEach((row) => {
      productsForBoardRow(row).forEach((product) => {
        const name = product.name;
        const current = groups.get(name) || { product: name, rows: [], count: 0, spend: 0, gmv: 0, latest: "", catalog: product };
        current.rows.push(row);
        current.count += 1;
        current.spend += calc(row).spend + productsCostTotal([product], sampleQuantity(row));
        current.gmv += number(row.gmv);
        current.latest = [current.latest, placementDate(row)].sort().at(-1) || "";
        current.catalog = current.catalog?.id ? current.catalog : product;
        groups.set(name, current);
      });
    });
    return Array.from(groups.values()).sort((a, b) => b.count - a.count || String(b.latest).localeCompare(String(a.latest)) || a.product.localeCompare(b.product, "zh-CN"));
  }

  function reportYears() {
    return Array.from(new Set([
      today().slice(0, 4),
      ...placements.map((item) => String(item.publishedAt || "").slice(0, 4)).filter((year) => /^\d{4}$/.test(year)),
      ...placements.map((item) => cooperationRecordDate(item).slice(0, 4)).filter((year) => /^\d{4}$/.test(year)),
    ])).sort((a, b) => b.localeCompare(a));
  }

  function periodOptions(includeUnpublished = false) {
    const options = reportYears().flatMap((year) => [
      { value: year, label: `${year}年全年` },
      ...Array.from({ length: 12 }, (_, index) => {
        const month = String(12 - index).padStart(2, "0");
        return { value: `${year}-${month}`, label: `${year}年${month}月` };
      }),
    ]);
    if (includeUnpublished) options.unshift({ value: "all", label: "全部时间" }, { value: "unpublished", label: "未发布 / 待排期" });
    return options;
  }

  function renderPeriodControls() {
    const overview = $('#overview-period');
    if (overview) { overview.innerHTML = periodOptions(false).map(o=>`<option value="${o.value}">${o.label}</option>`).join(''); overview.value = overviewPeriod; }
    const ledger = $('#ledger-period');
    if (ledger) {
      const options = ledgerPeriodOptions();
      ledger.innerHTML = options.map(o=>`<option value="${o.value}">${o.label}</option>`).join(''); ledger.value = ledgerPeriod;
    }
    const label = $('#ledger-period-label'), toggle = $('#ledger-month-toggle');
    if (label) label.textContent = ledgerPeriodMode === 'month' ? '发布月份' : 'PR 发布周期';
    if (toggle) { toggle.textContent = ledgerPeriodMode === 'month' ? '按发布周期显示' : '按月显示'; toggle.setAttribute('aria-pressed', String(ledgerPeriodMode === 'month')); }
  }

  function renderProductBoard() {
    const rows=placementsForCooperationPeriod(overviewPeriod);
    const groups=PromotionData.rankedProducts(rows,productCatalog,boardFilters);
    const recordIds=new Set(groups.flatMap(g=>g.recordIds));
    const categories=[...new Set(productCatalog.flatMap(PromotionData.productCategories))].sort();
    const category=$('#ranking-category');
    if(category){category.innerHTML='<option value="all">全部类目</option>'+categories.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');category.value=boardFilters.category;}
    $('#product-board-title').textContent=periodLabel(overviewPeriod)+' · 商品合作排行';
    $('#monthly-started-card').innerHTML=`<strong>${recordIds.size}</strong><span>条合作 · ${groups.length} 个 SKU</span><small>已寄样起归待发布；不计待建联、待寄样。每款合作去重。</small>`;
    $('#product-board').innerHTML=`<div class="ranking-summary"><button type="button" class="text-button" data-cooperation-records="all">查看这 ${recordIds.size} 条记录</button><span>按合作数量从高到低 · 包含该类目商品的套餐也会列出</span></div><div class="ranking-scroll" tabindex="0" aria-label="商品合作数量排行，可滚动"><table><thead><tr><th>排名</th><th>商品／套餐</th><th>合作数</th><th>待发布</th><th>已发布</th><th>操作</th></tr></thead><tbody>${groups.map((g,i)=>`<tr><td>${i+1}</td><td><strong>${escapeHtml(g.product.name)}</strong><small>${escapeHtml(PromotionData.productCategories(g.product).join(' / ')||'类目待补')}${g.product.promotionOnly?' · 推广专用 SKU':''}</small></td><td><b>${g.count}</b></td><td>${g.pending}</td><td>${g.published}</td><td><button type="button" data-cooperation-records="${escapeHtml(g.product.id)}">查看合作</button>${g.product.promotionOnly?`<button type="button" data-edit-promo-sku="${escapeHtml(g.product.id)}">编辑 SKU</button>`:''}</td></tr>`).join('')||'<tr><td colspan="6">此范围暂无待发布或已发布合作，可调整月份、类目或搜索条件。</td></tr>'}</tbody></table></div>`;
    const clear=$('#clear-ranking-filter');if(clear)clear.hidden=!boardRecordIds;
  }

  function renderBudgetPanel() {
    const panel = $("#budget-panel");
    if (!panel) return;
    const label = periodLabel(overviewPeriod);
    const summary = periodFinanceSummary(overviewPeriod);
    const isMonthly = /^\d{4}-\d{2}$/.test(overviewPeriod);
    const progress = summary.budget ? Math.min(summary.budgetRate, 1) : 0;
    const tone = summary.budget && summary.paidCooperation > summary.budget ? "over" : summary.budgetRate >= 0.8 ? "warning" : "";
    const budgetNote = isMonthly
      ? "按合作发起/录入月份扣合作费；未发布也会占用预算，免费合作不会占用预算"
      : "全年视图按合作发起/录入月份汇总已设置的月度预算";
    const inputValue = isMonthly ? number(monthlyBudgets[overviewPeriod]) || "" : "";
    const connectionNote = wholesaleCostStatus.connected
      ? `订货后台已连接：${wholesaleCostStatus.customProductCount} 个后台新增产品，${wholesaleCostStatus.costSeedCount + wholesaleCostStatus.costSettingsCount} 组成本，${wholesaleCostStatus.orderCount} 笔订单`
      : "订货后台成本未连接，请先配置后台账号环境变量";
    const costNote = summary.missingCost
      ? `${summary.missingCost} 条投放未完整关联真实成本`
      : "已按订货后台真实成本累计";
    panel.innerHTML = `
      <div class="budget-head">
        <div>
          <span class="eyebrow">MONTHLY BUDGET</span>
          <h2>${escapeHtml(label)} 合作预算与成本</h2>
          <p>${escapeHtml(`${budgetNote}；${connectionNote}`)}</p>
        </div>
        <label class="budget-input">
          <span>${isMonthly ? "本月合作预算" : "月预算汇总"}</span>
          <input id="monthly-budget-input" type="number" min="0" step="100" value="${escapeHtml(inputValue)}" ${isMonthly ? "" : "disabled"} placeholder="${isMonthly ? "填写预算" : money(summary.budget)}" />
        </label>
      </div>
      <div class="budget-progress ${tone}">
        <span style="width:${Math.round(progress * 100)}%"></span>
      </div>
      <div class="budget-grid">
        <div><span>付费合作已用</span><strong>${money(summary.paidCooperation)}</strong><small>${summary.paidCount} 条付费合作</small></div>
        <div><span>预算剩余</span><strong class="${summary.remaining < 0 ? "negative" : ""}">${summary.budget ? money(summary.remaining) : "未设置"}</strong><small>${summary.budget ? `已用 ${Math.round(summary.budgetRate * 100)}%` : "先填写本月预算"}</small></div>
        <div><span>产品成本累计</span><strong>${summary.productCost ? money(summary.productCost) : "未连接"}</strong><small>${escapeHtml(costNote)}</small></div>
        <div><span>样品/履约成本</span><strong>${money(summary.fulfillmentCost)}</strong><small>来自台账手填成本</small></div>
        <div><span>订单与GMV</span><strong>${compact(summary.orders)} 单</strong><small>GMV ${money(summary.gmv)}</small></div>
        <div><span>总成本口径</span><strong>${money(summary.totalCost)}</strong><small>合作费 + 产品成本 + 履约成本</small></div>
      </div>
    `;
  }

  function renderMetrics() {
    const rows = overviewPlacements();
    const likes = rows.reduce((sum, item) => sum + number(item.likes), 0);
    const saves = rows.reduce((sum, item) => sum + number(item.saves), 0);
    const comments = rows.reduce((sum, item) => sum + number(item.comments), 0);
    const poor = rows.filter(item=>prReview(item).key==='below').length;
    const metrics = [
      ["已发布投放", compact(rows.length), periodLabel(overviewPeriod), "accent-teal"],
      ["点赞", compact(likes), `平均 ${rows.length ? compact(Math.round(likes / rows.length)) : 0}`, "accent-blue"],
      ["收藏", compact(saves), `平均 ${rows.length ? compact(Math.round(saves / rows.length)) : 0}`, "accent-amber"],
      ["评论", compact(comments), `平均 ${rows.length ? compact(Math.round(comments / rows.length)) : 0}`, "accent-violet"],
      ["数据较差", compact(poor), "已录入数据且点赞少于 200", "accent-coral"],
    ];
    $("#metric-grid").innerHTML = metrics.map(([label, value, note, cls]) => `
      <article class="metric-card ${cls}">
        <span>${label}</span>
        <strong>${value}</strong>
        <small>${note}</small>
      </article>
    `).join("");
  }

  function renderMonthlyStats() {
    const label = periodLabel(overviewPeriod);
    const rows = placementsForCooperationPeriod(overviewPeriod);
    const publishedRows = placementsForPeriod(overviewPeriod);
    const groups = Array.from(rows.reduce((map, item) => {
      const productNamesForRow = productNamesForPlacement(item);
      (productNamesForRow.length ? productNamesForRow : ["未填产品"]).forEach((name) => {
        const group = map.get(name) || { name, rows: [], spend: 0, productCost: 0, gmv: 0, exposure: 0, interactions: 0, clicks: 0, leads: 0, orders: 0 };
        const values = calc(item);
        group.rows.push(item);
        group.spend += values.spend;
        group.productCost += placementProductCost(item);
        group.gmv += number(item.gmv);
        group.exposure += number(item.exposure);
        group.interactions += values.interactions;
        group.clicks += number(item.clicks);
        group.leads += number(item.leads);
        group.orders += number(item.orders);
        map.set(name, group);
      });
      return map;
    }, new Map()).values()).map((group) => ({
      ...group,
      totalCost: group.spend + group.productCost,
      roas: group.spend + group.productCost ? group.gmv / (group.spend + group.productCost) : 0,
      interactionRate: group.clicks ? group.interactions / group.clicks : 0,
    }));
    const creatorsByLikes = Array.from(publishedRows.reduce((map, item) => {
      const name = item.creator || "未填达人";
      const group = map.get(name) || { name, rows: [], likes: 0 };
      group.rows.push(item);
      group.likes += number(item.likes);
      map.set(name, group);
      return map;
    }, new Map()).values()).sort((a, b) => b.likes - a.likes || b.rows.length - a.rows.length).slice(0, 3);
    const most = [...groups].sort((a, b) => b.rows.length - a.rows.length || b.gmv - a.gmv).slice(0, 3);
    const best = [...groups].filter((item) => item.rows.some((row) => row.status === "已发布")).sort((a, b) => b.roas - a.roas || b.interactionRate - a.interactionRate || b.gmv - a.gmv).slice(0, 3);
    const productBlock = (title, items, empty) => `
      <article class="monthly-card">
        <h3>${title}</h3>
        ${items.length ? `<ol>${items.map((item) => `
          <li>
            <strong>${escapeHtml(item.name)}</strong>
            <span>${item.rows.length} 条 · 订单 ${compact(item.orders)} · 产品成本 ${money(item.productCost)} · ROAS ${ratio(item.roas)}</span>
          </li>
        `).join("")}</ol>` : `<p class="muted">${empty}</p>`}
      </article>
    `;
    const creatorBlock = `
      <article class="monthly-card">
        <h3>${label} 点赞达人 Top 3</h3>
        ${creatorsByLikes.length ? `<ol>${creatorsByLikes.map((item) => `
          <li>
            <strong>${escapeHtml(item.name)}</strong>
            <span>${compact(item.likes)} 赞 · ${item.rows.length} 条合作</span>
          </li>
        `).join("")}</ol>` : `<p class="muted">当前周期还没有点赞数据。</p>`}
      </article>
    `;
    $("#period-review-title").textContent = `${label} 合作产品复盘`;
    $("#monthly-product-stats").innerHTML = `
      ${productBlock(`${label} 合作最多 Top 3`, most, "当前周期还没有新增合作记录。")}
      ${productBlock(`${label} 数据最好 Top 3`, best, "当前周期还没有可复盘的已发布数据。")}
      ${creatorBlock}
    `;
  }

  function renderAnnualTrend() {
    const panel = $("#annual-trend-panel");
    if (!panel) return;
    const isAnnual = /^\d{4}$/.test(overviewPeriod);
    panel.hidden = !isAnnual;
    if (!isAnnual) return;

    const rows = filterSelectedProduct(placementsForPeriod(overviewPeriod));
    const months = Array.from({ length: 12 }, (_, index) => {
      const month = String(index + 1).padStart(2, "0");
      const monthRows = rows.filter((item) => String(item.publishedAt || "").slice(0, 7) === `${overviewPeriod}-${month}`);
      return {
        label: `${index + 1}月`,
        likes: monthRows.reduce((sum, item) => sum + number(item.likes), 0),
        saves: monthRows.reduce((sum, item) => sum + number(item.saves), 0),
        comments: monthRows.reduce((sum, item) => sum + number(item.comments), 0),
      };
    });
    const maxValue = Math.max(1, ...months.flatMap((month) => [month.likes, month.saves, month.comments]));
    const width = 920;
    const height = 270;
    const left = 58;
    const right = 24;
    const top = 20;
    const bottom = 42;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const x = (index) => left + (plotWidth / 11) * index;
    const y = (value) => top + plotHeight - (value / maxValue) * plotHeight;
    const series = [
      { key: "likes", color: "#17665d", label: "点赞" },
      { key: "saves", color: "#c78a21", label: "收藏" },
      { key: "comments", color: "#b04444", label: "评论" },
    ];
    const grid = [0, .25, .5, .75, 1].map((ratioValue) => {
      const gridY = top + plotHeight - plotHeight * ratioValue;
      return `<line x1="${left}" y1="${gridY}" x2="${width - right}" y2="${gridY}" class="chart-grid-line" />
        <text x="${left - 10}" y="${gridY + 4}" text-anchor="end" class="chart-axis-label">${compact(Math.round(maxValue * ratioValue))}</text>`;
    }).join("");
    const lines = series.map((item) => {
      const points = months.map((month, index) => `${x(index)},${y(month[item.key])}`).join(" ");
      const dots = months.map((month, index) => `<circle cx="${x(index)}" cy="${y(month[item.key])}" r="4" fill="${item.color}"><title>${month.label} ${item.label} ${compact(month[item.key])}</title></circle>`).join("");
      return `<polyline points="${points}" fill="none" stroke="${item.color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />${dots}`;
    }).join("");
    const xLabels = months.map((month, index) => `<text x="${x(index)}" y="${height - 14}" text-anchor="middle" class="chart-axis-label">${month.label}</text>`).join("");
    $("#annual-trend-title").textContent = `${overviewPeriod}年互动趋势`;
    $("#annual-trend-chart").innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${overviewPeriod}年每月点赞收藏评论折线图">
        ${grid}${lines}${xLabels}
      </svg>
    `;
  }

  function renderStatusBoard() {
    const rows = overviewPlacements();
    const total = Math.max(rows.length, 1);
    const tiles = statuses.map((status) => {
      const count = rows.filter((item) => item.status === status).length;
      return `
        <article class="status-tile ${statusClass(status)}">
          <span>${status}</span>
          <strong>${count}</strong>
          <div class="bar"><span style="width: ${Math.round(count / total * 100)}%"></span></div>
        </article>
      `;
    });
    $("#status-board").innerHTML = tiles.join("");
  }

  function renderRanking() {
    const ranked = overviewPlacements()
      .sort((a, b) => number(b.likes) - number(a.likes) || number(b.saves) - number(a.saves) || number(b.comments) - number(a.comments))
      .slice(0, 5);
    $("#creator-ranking").innerHTML = ranked.length ? ranked.map((item) => {
      return `
        <div class="rank-item">
          <div>
            <strong>${escapeHtml(item.creator)}</strong>
            <div class="muted">${escapeHtml(placementProductName(item))} · ${compact(item.likes)}赞 · ${compact(item.saves)}收藏 · ${compact(item.comments)}评论</div>
          </div>
          <span class="rank-score">${compact(item.likes)} 赞</span>
        </div>
      `;
    }).join("") : `<div class="empty-state">发布后录入点赞、收藏和评论，这里会自动出现达人互动排行。</div>`;
  }

  function conversionOwnerIsMe(item) {
    if (!currentUser) return false;
    if (item.ownerId || item.ownerUserId) return (item.ownerId || item.ownerUserId) === currentUser.id;
    if (item.ownerUsername) return item.ownerUsername === currentUser.username;
    return Boolean(item.owner && [currentUser.name, currentUser.username].filter(Boolean).includes(item.owner));
  }

  function conversionReviewFor(item) {
    const review = item.conversionReview;
    return review && review.publishedAt === String(item.publishedAt || '').trim() && review.url === String(item.url || '').trim() ? review : null;
  }

  function conversionRequirements(item) {
    return conversionChecks.map(([value]) => value).filter(value => Array.isArray(item.conversionMethods) && item.conversionMethods.includes(value));
  }

  function conversionMethodsComplete(item, methods) {
    const required = conversionRequirements(item);
    return required.length ? required.every(value => methods.includes(value)) : conversionChecks.some(([value]) => methods.includes(value));
  }

  function conversionSavePending(item) {
    if (!cloud?.ready || !item.conversionReview) return false;
    const saved = cloud.base?.placements?.find(row => row.id === item.id)?.conversionReview;
    return JSON.stringify(saved || null) !== JSON.stringify(item.conversionReview);
  }

  function conversionCheckComplete(item) {
    const review = conversionReviewFor(item);
    return Boolean(review?.completedAt && conversionMethodsComplete(item, review.methods || []));
  }

  function needsConversionCheck(item) {
    return prPublished(item) && (!conversionCheckComplete(item) || conversionSavePending(item));
  }

  function conversionTasks() {
    return prUniqueRows(scopedPlacements()).filter(needsConversionCheck)
      .sort((a,b) => Number(conversionOwnerIsMe(b)) - Number(conversionOwnerIsMe(a)) || String(a.publishedAt || '').localeCompare(String(b.publishedAt || '')))
      .map(item => ({...item, task: {kind:'conversion-check',priority:'高',rank:priorityRank['高'],warnings:[],
        reason:`负责 PR：${item.owner || item.ownerUsername || '负责人待补'}${conversionOwnerIsMe(item) ? ' · 待你核查' : ''}`,
        action:'打开笔记检查评论区，勾选实际完成的转化项目。'}}));
  }

  function conversionReviewDisplay(item, editable = false) {
    const review = conversionReviewFor(item), methods = review?.methods || [], required = conversionRequirements(item);
    const pending = conversionSavePending(item), complete = conversionCheckComplete(item) && !pending;
    const remaining = required.filter(value => !methods.includes(value));
    const history = Array.isArray(item.conversionReview?.history) ? item.conversionReview.history : [];
    const timeLabel = value => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}) : '时间待核';
    const panel = `<div class="conversion-review" ${editable ? `data-conversion-check="${escapeHtml(item.id)}"` : ''}>
      <strong class="${complete ? 'conversion-done' : ''}">${pending ? '核查结果待同步确认' : complete ? '转化已核查' : '转化待核查'}</strong>
      <small>负责 PR：${escapeHtml(item.owner || item.ownerUsername || '负责人待补')}${!complete && conversionOwnerIsMe(item) ? ' · 待你核查' : ''}</small>
      <small>约定转化：${escapeHtml(required.join('、') || '未约定具体方式，核实链接或评论回复')}</small>
      ${editable ? `<div class="conversion-check-options">${conversionChecks.map(([value,label]) => `<label><input type="checkbox" data-conversion-method value="${value}" ${methods.includes(value) ? 'checked' : ''} ${conversionSaves.has(item.id) || pending ? 'disabled' : ''} />${label}${required.includes(value) ? '<small>（约定项）</small>' : ''}</label>`).join('')}</div>
        <small role="status">${pending ? '尚未获服务器确认，记录继续保留在待办；恢复连接后自动重试。' : complete ? '已移出转化待办；如需重新核查，可取消勾选。' : '勾选后自动保存，完成约定项目即移出转化待办；7天数据仍单独提醒。'}</small>` : ''}
      ${!complete && !pending && remaining.length ? `<small class="conversion-remaining">还需核查：${escapeHtml(remaining.join('、'))}</small>` : ''}
      ${review?.checkedAt ? `<small>最近核查：${escapeHtml(review.checkedBy?.name || review.checkedBy?.username || '未记录')} · ${escapeHtml(timeLabel(review.checkedAt))} · ${escapeHtml(methods.join('、') || '需重新核查')}</small>` : ''}
      ${history.length ? `<details class="row-details"><summary>核查记录（${history.length}）</summary><ul>${[...history].reverse().map(entry => `<li>${escapeHtml(timeLabel(entry.at))} · ${escapeHtml(entry.by?.name || entry.by?.username || '未记录')} · ${escapeHtml((entry.methods || []).join('、') || '取消勾选，重新核查')} · ${entry.completed ? '已完成' : '待继续核查'}</li>`).join('')}</ul></details>` : ''}
    </div>`;
    return complete ? `<details class="conversion-completed"><summary><strong>转化已核查</strong><span>展开核查详情</span></summary>${panel}</details>` : panel;
  }

  async function saveConversionCheck(panel) {
    const id = panel.dataset.conversionCheck, item = placements.find(row => row.id === id);
    if (!item || !prPublished(item) || conversionSaves.has(id) || conversionSavePending(item)) return;
    if (cloud && (!cloud.ready || cloud.conflict || cloud.stopped)) {toast('请先恢复登录或处理同步冲突，核查结果尚未提交');return;}
    const methods = Array.from(panel.querySelectorAll('[data-conversion-method]:checked'), input => input.value).filter(value => conversionChecks.some(([key]) => key === value));
    const previous = conversionReviewFor(item);
    if (JSON.stringify(previous?.methods || []) === JSON.stringify(methods)) return;
    const now = new Date().toISOString(), by = {id:currentUser?.id || '',name:currentUser?.name || '',username:currentUser?.username || ''};
    const completed = conversionMethodsComplete(item, methods), publishedAt = String(item.publishedAt || '').trim(), url = String(item.url || '').trim();
    const history = Array.isArray(item.conversionReview?.history) ? item.conversionReview.history : [];
    item.conversionReview = {publishedAt,url,methods,checkedAt:now,checkedBy:by,completedAt:completed ? now : '',
      history:[...history,{at:now,by,methods,completed,publishedAt,url}]};
    item.updatedAt = now;
    conversionSaves.add(id);
    panel.querySelectorAll('[data-conversion-method]').forEach(input => input.disabled = true);
    try {
      savePlacements();
      const confirmed = await flushServerSave();
      toast(confirmed && !conversionSavePending(placements.find(row=>row.id===id) || item)
        ? completed ? '转化核查已完成，记录已保留' : '核查进度已保存，未完成项目继续提醒'
        : '核查结果尚未获服务器确认，继续保留在待办中');
    } catch { toast('核查结果待同步，请查看顶部同步状态'); }
    finally {conversionSaves.delete(id);renderAll();}
  }

  function renderFollowups() {
    const tasks = followupTasks();
    const conversion = conversionTasks();
    const bucket = (predicate) => tasks.filter((item) => predicate(item));
    const buckets = {
      pendingContact: bucket((item) => item.task.kind === "pending-contact"),
      informationCheck: bucket((item) => item.task.kind === "information-check"),
      scriptConfirmed: bucket((item) => item.task.kind === "script-confirmed"),
      sampleShipping: bucket((item) => item.task.kind === "sample-shipping"),
      waitingPublish: bucket((item) => item.task.kind === "waiting-publish"),
      publishOverdue: bucket((item) => item.task.kind === "publish-overdue" && item.task.delayLevel?.key === "overdue"),
      publishDelay5: bucket((item) => item.task.kind === "publish-overdue" && item.task.delayLevel?.key === "delay5"),
      publishDelay10: bucket((item) => item.task.kind === "publish-overdue" && item.task.delayLevel?.key === "delay10"),
      publishedWaiting: bucket((item) => item.task.kind === "published-waiting"),
      day7Review: bucket((item) => item.task.kind === "day7-review"),
      conversionCheck: conversionOwnerScope === 'mine' ? conversion.filter(conversionOwnerIsMe) : conversion,
    };
    const summaryGroups = [
      {
        title: "合作推进",
        note: "从建联到寄样、等待发布",
        cards: [
          ["待建联", buckets.pendingContact.length, "联系博主并确认合作", "accent-blue", "followup-pending-contact"],
          ["新增合作未寄样", buckets.sampleShipping.length, "寄了后勾选并填单号", "accent-amber", "followup-sample-shipping"],
          ["等待发布", buckets.waitingPublish.length, "已推进到发布排期", "accent-blue", "followup-waiting-publish"],
          ["脚本已确认", buckets.scriptConfirmed.length, "脚本已确认，跟进发布安排", "accent-teal", "followup-script-confirmed"],
        ],
      },
      {
        title: "发布",
        note: "发布催办与评论区转化核查",
        cards: [
          ["约定时间未发布", buckets.publishOverdue.length, "到期0-4天", "accent-coral", "followup-publish-overdue"],
          ["发布拖延达5天", buckets.publishDelay5.length, "拖延5-9天", "accent-amber", "followup-publish-delay5"],
          ["发布拖延10天以上", buckets.publishDelay10.length, "严重拖延", "accent-coral", "followup-publish-delay10"],
          ["转化待核查", conversion.length, `其中${conversion.filter(conversionOwnerIsMe).length}条待你核查`, "accent-teal", "followup-conversion-check"],
        ],
      },
      {
        title: "填数据",
        note: "发布后的7天数据补录",
        cards: [
          ["已发布未满7天", buckets.publishedWaiting.length, "满200赞即达标，7天仍须填", "accent-teal", "followup-published-waiting"],
          ["已发布达7天待填", buckets.day7Review.length, "录入点赞、收藏、评论", "accent-violet", "followup-day7-review"],
          ...(buckets.informationCheck.length ? [["日期或状态待核", buckets.informationCheck.length, "补齐实际发布日期后自动分组", "accent-coral", "followup-information-check"]] : []),
        ],
      },
    ];
    $('#followup-summary').innerHTML = summaryGroups.map(group=>`
      <section class="followup-summary-group" aria-label="${escapeHtml(group.title)}">
        <div class="followup-summary-head"><h2>${escapeHtml(group.title)}</h2><span>${escapeHtml(group.note)}</span></div>
        <div class="followup-summary-cards">${group.cards.map(([label,value,note,cls,target])=>`
          <button class="metric-card followup-jump-card ${cls}" type="button" data-jump-target="${target}" aria-label="${escapeHtml(label)}，${value}条，${escapeHtml(note)}">
            <span class="summary-label">${escapeHtml(label)}</span>
            <div class="summary-value-line"><strong>${value}</strong><small><i class="status-dot" aria-hidden="true"></i>${escapeHtml(note)}</small></div>
          </button>`).join('')}</div>
      </section>`).join('');
    const groups = [
      {
        title: "合作推进",
        note: "跟进寄样、脚本确认与发布安排。",
        sections: [
          ["followup-pending-contact", "待建联", "已登记、尚待联系确认的合作。", buckets.pendingContact],
          ["followup-script-confirmed", "脚本已确认", "编辑记录，将投放状态设为“脚本已确认”后显示在这里；到期未发布会进入发布提醒。", buckets.scriptConfirmed],
          ["followup-sample-shipping", "新增合作未寄样", "寄出后直接勾选，并填写快递单号。", buckets.sampleShipping],
          ["followup-waiting-publish", "等待发布", "已经进入发布排期，但还没到约定时间。", buckets.waitingPublish],
          ...(buckets.informationCheck.length ? [["followup-information-check", "日期或状态异常", "原记录保留，请打开记录核对日期和状态。", buckets.informationCheck]] : []),
        ],
      },
      {
        title: "发布",
        note: "跟进发布进度；发布后提醒负责 PR 核查评论区转化。",
        sections: [
          ["followup-publish-overdue", "约定时间未发布", "拖延5天以内，先确认是否今天发布或改期。", buckets.publishOverdue],
          ["followup-publish-delay5", "发布拖延达5天", "拖延5-9天，建议标记风险并催最终时间。", buckets.publishDelay5],
          ["followup-publish-delay10", "发布拖延10天以上", "严重拖延，优先处理是否暂停合作。", buckets.publishDelay10],
          ["followup-conversion-check", "转化待核查", "勾选完成约定转化项目后移出待办，核查记录保留在投放台账。", buckets.conversionCheck],
        ],
      },
      {
        title: "填数据",
        note: "发布后按7天统计周期管理数据补录。",
        sections: [
          ["followup-published-waiting", "已发布未满7天", "可提前填当前数据；达到200赞即达标，满7天仍须再填。", buckets.publishedWaiting],
          ["followup-day7-review", "已发布达7天等待填写数据", "包括提前达标的记录：满7天后仍须补填点赞、收藏、评论。", buckets.day7Review],
        ],
      },
    ];
    if (boardRecordIds) {
      const listed = new Set(groups.flatMap(g=>g.sections.flatMap(section=>section[3].map(item=>item.id))));
      const remaining = tasks.filter(item=>!listed.has(item.id));
      if (remaining.length) groups.push({title:'其他合作记录',note:'当前商品筛选内的已完成记录',sections:[['followup-completed','已完成／其他记录','原合作记录保留，可继续查看或编辑。',remaining]]});
    }
    followupGroups = new Map(groups.flatMap(group => group.sections.map(([id, title, note, items]) => [id, items.map(item => item.id)])));
    const visibleIds = new Set([...followupGroups.values()].flat());
    selectedFollowupIds = new Set([...selectedFollowupIds].filter(id => visibleIds.has(id)));
    $("#followup-list").innerHTML = groups.map((group) => `
      <section class="followup-block">
        <div class="followup-block-head">
          <h2>${escapeHtml(group.title)}</h2>
          <span class="muted">${escapeHtml(group.note)}</span>
        </div>
        <div class="followup-section-list">
          ${group.sections.map(([id, title, note, items]) => followupBucket(id, title, note, items)).join("")}
        </div>
      </section>
    `).join("");
    updateFollowupSelection();
  }

  function followupBucket(id, title, note, items) {
    return `
      <section class="followup-bucket" id="${escapeHtml(id)}">
        <div class="followup-bucket-head">
          <div>
            <h3>${escapeHtml(title)}</h3>
            <span class="muted">${escapeHtml(note)}</span>
          </div>
          <div class="followup-bucket-tools"><strong>${items.length}</strong>
            ${id === 'followup-conversion-check' ? `<label>核查范围<select id="conversion-owner-filter"><option value="all" ${conversionOwnerScope==='all'?'selected':''}>全部 PR</option><option value="mine" ${conversionOwnerScope==='mine'?'selected':''}>只看我负责的</option></select></label>` : ''}
            ${items.length ? `<label class="followup-select"><input type="checkbox" data-followup-group="${escapeHtml(id)}" />全选本组</label>` : ""}
          </div>
        </div>
        ${id === 'followup-published-waiting' && scopedPlacements().some(item => prPublished(item) && placementInformationIssue(item)) ? '<p class="publication-date-hint">有已发布记录的实际日期待核，暂未计入本组。<button type="button" class="text-button" data-jump-target="followup-information-check">查看并补齐发布日期</button></p>' : ''}
        <div class="task-list">
          ${items.length ? items.map(renderFollowupTaskCard).join("") : `<div class="empty-state">暂无记录。</div>`}
        </div>
      </section>
    `;
  }

  function followupCreatorLink(item) {
    const direct = normalizeProfileLink(item.creatorProfile);
    if (direct) return direct;
    const linked = creators.filter(creator => creator.placementIds?.includes(item.id));
    const matching = linked.length ? linked : creators.filter(creator => creatorKey(creator.name) === creatorKey(item.creator));
    return matching.length === 1 ? normalizeProfileLink(matching[0].profileLink) : '';
  }

  function renderFollowupTaskCard(item) {
    const task = item.task;
    const profileLink = followupCreatorLink(item);
    const delayLevel = task.delayLevel;
    const cls = delayLevel?.tone || (task.priority === "最高" ? "coral" : task.priority === "高" ? "amber" : task.priority === "中" ? "blue" : "gray");
    return `
      <article class="task-card ${task.kind === "publish-overdue" ? "publish-overdue-card" : ""} ${task.kind === "sample-shipping" ? "sample-shipping-card" : ""} ${task.kind === "day7-review" ? "day7-review-card" : ""}">
        <div>
          <h3>${profileLink ? `<a class="followup-creator-link" href="${escapeHtml(profileLink)}" target="_blank" rel="noopener noreferrer" title="打开 ${escapeHtml(item.creator)} 的主页">${escapeHtml(item.creator)}</a>` : escapeHtml(item.creator)} · ${escapeHtml(placementProductName(item))}</h3>
          <p>${escapeHtml(task.reason)}</p>
          <p>${escapeHtml(task.action)}</p>
          <div class="task-meta">
            <span class="pill ${cls}">${task.priority}优先级</span>
            ${delayLevel ? `<span class="pill ${delayLevel.tone}">${escapeHtml(delayLevel.label)} · ${escapeHtml(delayLevel.note)}</span>` : ""}
            <span class="pill gray">实际发布 ${escapeHtml(item.publishedAt || "未填")}</span>
            <span class="pill gray">约定发布 ${escapeHtml(publishDueDate(item) || "未填")}</span>
            <span class="pill gray">单号 ${escapeHtml(sampleTrackingNumber(item) || "未填")}</span>
          </div>
          ${task.kind === "sample-shipping" ? sampleShipmentForm(item) : ""}
          ${task.kind === "day7-review" ? performanceReviewForm(item) : ""}
          ${task.kind === "conversion-check" ? conversionReviewDisplay(item, true) : ""}
          ${task.warnings.length ? `<p><strong>风险提醒：</strong>${task.warnings.map(escapeHtml).join("；")}。</p>` : ""}
        </div>
        <div class="task-action">
          <label class="followup-select"><input type="checkbox" data-followup-select="${escapeHtml(item.id)}" aria-label="选择 ${escapeHtml(item.creator)} · ${escapeHtml(placementProductName(item))}" />选择</label>
          ${['day7-review','conversion-check'].includes(task.kind) && normalizeProfileLink(item.url) ? `<a class="secondary-button small" href="${escapeHtml(normalizeProfileLink(item.url))}" target="_blank" rel="noreferrer">打开笔记</a>` : ""}
          ${task.kind==='conversion-check' && !normalizeProfileLink(item.url) ? '<small class="danger-text">请编辑补填笔记链接</small>' : ''}
          <button class="secondary-button small" data-edit="${item.id}">${task.kind === "day7-review" ? "编辑全部" : "编辑记录"}</button>
          <span class="muted">${escapeHtml(item.contactMethod || "未填联系方式")}</span>
        </div>
      </article>
    `;
  }

  function performanceReviewForm(item) {
    return `
      <form class="review-quick-form" data-review-form="${escapeHtml(item.id)}"><small class="review-form-note">${prAge(item)>=7?'填写满7天后的数据，已达标任务保留原周期。':'当前数据：满200赞立即达标，第7天仍需再次填写。'}</small>
        <label>数据日期<input data-review-field="recordedAt" type="date" required min="${escapeHtml(prDate(item.publishedAt))}" max="${prToday()}" value="${prToday()}" /></label>
        <label>点赞<input data-review-field="likes" type="number" required min="0" step="1" inputmode="numeric" value="${number(item.likes)}" /></label>
        <label>收藏<input data-review-field="saves" type="number" required min="0" step="1" inputmode="numeric" value="${number(item.saves)}" /></label>
        <label>评论<input data-review-field="comments" type="number" required min="0" step="1" inputmode="numeric" value="${number(item.comments)}" /></label>
        <button class="primary-button small" type="submit">保存数据</button>
      </form>
    `;
  }

  function filteredCreators() {
    const query = $("#creator-search")?.value.trim().toLowerCase() || "";
    const type = $("#creator-type-filter")?.value || "all";
    const tier = $("#creator-tier-filter")?.value || "all";
    const outreach = $("#creator-outreach-filter")?.value || "all";
    const added = $("#creator-added-filter")?.value || "all";
    const contact = $("#creator-contact-filter")?.value || "all";
    const sort = $("#creator-sort")?.value || "fans";
    const rows = creators.filter((item) => {
      const status = creatorOutreachStatus(item);
      const products = creatorCooperatedProducts(item).join(" ");
      const tags = creatorTagList(item.creatorTags).join(" ");
      const delayTag = creatorDelayTag(item)?.label || "";
      const haystack = [item.name, item.email, item.wechat, item.contactAddress, item.lastProduct, products, tags, delayTag, item.source, status, creatorCreatedDate(item)].join(" ").toLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (type !== "all" && item.creatorType !== type) return false;
      if (tier !== "all" && item.tier !== tier) return false;
      if (outreach === "need" && !canOutreachCreator(item)) return false;
      if (outreach === "sent" && !["草稿已生成", "已发出", "已回复"].includes(status)) return false;
      if (outreach === "wechat" && status !== "已加微信") return false;
      if (!matchesCreatorAddedFilter(item, added)) return false;
      if (contact === "email" && !creatorEmail(item)) return false;
      if (contact === "wechat" && !creatorWechat(item)) return false;
      if (contact === "email-no-wechat" && (!creatorEmail(item) || creatorWechat(item))) return false;
      return true;
    });
    return rows.sort((a, b) => {
      if (sort === "count") return number(b.cooperationCount) - number(a.cooperationCount) || number(b.fanCount) - number(a.fanCount);
      if (sort === "recent") return String(b.lastCooperationAt || "").localeCompare(String(a.lastCooperationAt || "")) || number(b.fanCount) - number(a.fanCount);
      if (sort === "created") return creatorCreatedOrder(b) - creatorCreatedOrder(a) || number(b.fanCount) - number(a.fanCount);
      return number(b.fanCount) - number(a.fanCount);
    });
  }

  function renderCreators() {
    fillSelect("#creator-type-filter", creatorTypeOptions(), "全部类型");
    $("#creator-type-list").innerHTML = creatorTypeOptions().map((type) => `<option value="${escapeHtml(type)}"></option>`).join("");
    selectedCreatorIds = new Set([...selectedCreatorIds].filter((id) => canSelectCreator(creators.find((item) => item.id === id))));
    const total = creators.length;
    const head = creators.filter((item) => item.tier === "头部").length;
    const middle = creators.filter((item) => item.tier === "中部").length;
    const tail = creators.filter((item) => item.tier === "尾部").length;
    const amateur = creators.filter((item) => item.tier === "素人").length;
    const completedProfiles = creators.filter(creatorClassificationComplete).length;
    const needsOutreach = creators.filter(canOutreachCreator).length;
    const hasWechat = creators.filter((item) => creatorOutreachStatus(item) === "已加微信").length;
    const blacklisted = creators.filter((item) => item.isBlacklisted).length;
    const delayTagged = creators.filter(creatorDelayTag).length;
    const summary = [
      ["达人总数", total, "Excel与合作台账合并去重", "accent-teal"],
      ["待建联", needsOutreach, "未加微信且未拉黑", "accent-amber"],
      ["已加微信", hasWechat, "可继续完善资料", "accent-blue"],
      ["头部达人", head, "粉丝数 20w 以上", "accent-coral"],
      ["中部达人", middle, "粉丝数 3w-20w", "accent-amber"],
      ["尾部达人", tail, "粉丝数 3k-3w", "accent-blue"],
      ["素人达人", amateur, "粉丝数 500-3k", "accent-violet"],
      ["资料已完善", completedProfiles, "主页、粉丝数与类型均已填写", "accent-violet"],
      ["黑名单", blacklisted, "原因可在表格内维护", "accent-coral"],
      ["拖延标签", delayTagged, "约定发布后仍未发布", "accent-coral"],
    ];
    $("#creator-summary").innerHTML = summary.map(([label, value, note, cls]) => `
      <article class="metric-card ${cls}">
        <span>${label}</span>
        <strong>${value}</strong>
        <small>${note}</small>
      </article>
    `).join("");
    renderClassificationWorkbench();

    const allRows = filteredCreators();
    const pageCount = Math.max(1, Math.ceil(allRows.length / creatorPageSize));
    creatorPage = Math.min(creatorPage, pageCount);
    const rows = allRows.slice((creatorPage - 1) * creatorPageSize, creatorPage * creatorPageSize);
    $("#creator-pagination").innerHTML = `<span>共 ${allRows.length} 位 · 第 ${creatorPage} / ${pageCount} 页 · 每页 ${creatorPageSize} 位</span><button type="button" data-creator-page="-1" ${creatorPage === 1 ? "disabled" : ""}>上一页</button><button type="button" data-creator-page="1" ${creatorPage === pageCount ? "disabled" : ""}>下一页</button>`;
    $("#creator-table").innerHTML = rows.length ? rows.map((item) => {
      const delayTag = creatorDelayTag(item), products = creatorCooperatedProducts(item), tags = creatorTagList(item.creatorTags);
      const email = creatorEmail(item), wechat = creatorWechat(item);
      return `<tr>
        <td data-label="操作"><div class="compact-row-actions"><button class="secondary-button small" data-edit-creator="${escapeHtml(item.id)}">编辑</button><input type="checkbox" data-select-creator="${escapeHtml(item.id)}" ${selectedCreatorIds.has(item.id)?'checked':''} ${canSelectCreator(item)?'':'disabled'} aria-label="选择${escapeHtml(item.name)}建联" /></div></td>
        <td data-label="达人"><div class="cell-title"><div class="creator-name-line">${item.isBlacklisted?'<span class="blacklist-badge">黑名单</span>':''}<strong>${escapeHtml(item.name)}</strong></div>
          ${item.isBlacklisted?`<span class="blacklist-reason">${escapeHtml(item.blacklistReason || '原因待补')}</span>`:''}
          ${delayTag?`<span class="pill ${delayTag.tone}">${escapeHtml(delayTag.label)}</span>`:''}
          <small class="creator-contact-email${email ? '' : ' muted'}">邮箱：${escapeHtml(email || '未填写')}</small>
          <small class="creator-contact-wechat${wechat ? '' : ' muted'}">微信：${escapeHtml(wechat || (creatorOutreachStatus(item) === '已加微信' ? '已添加，微信号未填写' : '未填写'))}</small>
          ${item.profileLink?`<a href="${escapeHtml(item.profileLink)}" target="_blank" rel="noreferrer">打开主页</a>`:''}
          <small class="muted">新增：${escapeHtml(creatorCreatedDate(item) || '未记录')}</small>
          ${tags.length?`<div class="creator-tags-inline">${tags.map(t=>`<span class="pill blue">${escapeHtml(t)}</span>`).join('')}</div>`:''}
        </div></td>
        <td data-label="类型／量级"><div class="cell-title"><span>${escapeHtml(item.creatorType || '未分类')}</span><span class="pill ${item.tier==='头部'?'coral':item.tier==='中部'?'amber':item.tier==='尾部'?'blue':'gray'}">${escapeHtml(item.tier || '待补')}</span></div></td>
        <td data-label="粉丝数"><strong>${escapeHtml(item.fansText || compact(item.fanCount))}</strong></td>
        <td data-label="合作"><div class="cell-title"><strong>${compact(item.cooperationCount)} 次合作</strong><div class="creator-products-inline">${products.slice(0,5).map(product=>`<span class="pill gray">${escapeHtml(product)}</span>`).join('') || '<span class="muted">产品未记录</span>'}</div><span class="muted">${escapeHtml(item.lastCooperationAt || '暂无日期')}</span></div></td>
        <td data-label="建联"><span class="pill ${outreachStatusClass(creatorOutreachStatus(item))}">${escapeHtml(creatorOutreachStatus(item))}</span>${canOutreachTarget(item)?`<button class="text-button" data-creator-outreach="${escapeHtml(item.id)}">建联</button>`:''}</td>
      </tr>`;
    }).join('') : '<tr><td colspan="6"><div class="empty-state">暂无匹配达人。</div></td></tr>';
    const selectableRows = allRows.filter(canSelectCreator);
    const selectAll = $("#select-all-outreach");
    if (selectAll) {
      selectAll.checked = selectableRows.length > 0 && selectableRows.every((item) => selectedCreatorIds.has(item.id));
      selectAll.indeterminate = selectableRows.some((item) => selectedCreatorIds.has(item.id)) && !selectAll.checked;
    }
    renderBlacklist();
  }

  function outreachStatusClass(status) {
    return {
      待建联: "amber",
      草稿已生成: "blue",
      已发出: "blue",
      已回复: "status-teal",
      已加微信: "status-green",
      不合适: "gray",
    }[status] || "gray";
  }

  function creatorClassificationComplete(item) {
    return Boolean(
      item &&
      normalizeProfileLink(item.profileLink) &&
      number(item.fanCount) > 0 &&
      item.creatorType &&
      item.creatorType !== "未分类"
    );
  }

  function pendingClassificationCreators() {
    const missingCount = (item) => (
      (!normalizeProfileLink(item.profileLink) ? 1 : 0) +
      (!number(item.fanCount) ? 1 : 0) +
      (!item.creatorType || item.creatorType === "未分类" ? 1 : 0)
    );
    return creators
      .filter((item) => !creatorClassificationComplete(item))
      .sort((a, b) => (
        missingCount(a) - missingCount(b) ||
        number(b.fanCount) - number(a.fanCount) ||
        number(b.cooperationCount) - number(a.cooperationCount)
      ));
  }

  function renderClassificationWorkbench() {
    const content = $("#classification-content");
    if (!content) return;
    const pending = pendingClassificationCreators();
    const completed = creators.length - pending.length;
    const percentDone = creators.length ? Math.round((completed / creators.length) * 100) : 0;
    $("#classification-progress").innerHTML = `
      <strong>${completed} / ${creators.length}</strong>
      <span>${percentDone}% 已完善</span>
      <div class="progress-track"><i style="width:${percentDone}%"></i></div>
    `;

    if (!pending.length) {
      classificationCreatorId = "";
      content.innerHTML = `<div class="empty-state">达人资料已全部完善。</div>`;
      return;
    }

    let current = pending.find((item) => item.id === classificationCreatorId);
    if (!current) current = pending[0];
    classificationCreatorId = current.id;
    const searchUrl = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(current.name)}`;
    const types = creatorTypeOptions().filter((type) => type !== "未分类");
    const tier = creatorTierByFans(current.fanCount);
    const missing = [
      !normalizeProfileLink(current.profileLink) ? "主页链接" : "",
      !number(current.fanCount) ? "粉丝数" : "",
      !current.creatorType || current.creatorType === "未分类" ? "达人类型" : "",
    ].filter(Boolean);

    content.innerHTML = `
      <div class="classification-layout">
        <aside class="classification-queue" aria-label="待完善达人队列">
          <div class="queue-title">
            <strong>待完善 ${pending.length} 位</strong>
            <span class="pill gray">人工确认模式</span>
          </div>
          <div class="queue-list">
            ${pending.slice(0, 8).map((item) => `
              <button type="button" class="queue-item ${item.id === current.id ? "active" : ""}" data-classification-select="${escapeHtml(item.id)}">
                <strong>${escapeHtml(item.name)}</strong>
                <span>${escapeHtml(item.creatorType || "未分类")} · ${escapeHtml(item.fansText || "粉丝待核对")}</span>
              </button>
            `).join("")}
          </div>
        </aside>
        <form id="classification-form" class="classification-form">
          <input type="hidden" name="id" value="${escapeHtml(current.id)}" />
          <input type="hidden" name="creatorName" value="${escapeHtml(current.name)}" />
          <div class="classification-identity">
            <div>
              <span class="eyebrow">CURRENT CREATOR</span>
              <h3>${escapeHtml(current.name)}</h3>
              <div class="missing-fields">${missing.map((field) => `<span>${escapeHtml(field)}待补充</span>`).join("")}</div>
            </div>
            <div class="classification-actions-top">
              <button type="button" class="secondary-button small" data-copy-classification-name>复制名称</button>
              <a class="primary-button small" href="${escapeHtml(searchUrl)}" target="_blank" rel="noreferrer">打开小红书搜索</a>
            </div>
          </div>
          <div class="classification-fields">
            <label class="wide">主页链接<input name="profileLink" type="text" inputmode="url" required value="${escapeHtml(current.profileLink || "")}" placeholder="可粘贴完整网址、短链接或小红书分享文案" /></label>
            <label>粉丝数量<input name="fansText" required value="${escapeHtml(current.fansText || (current.fanCount ? compact(current.fanCount) : ""))}" placeholder="例如：3.2w 或 32000" /></label>
            <label>达人类型
              <select name="creatorType" required>
                <option value="">请选择</option>
                ${types.map((type) => `<option value="${escapeHtml(type)}" ${type === current.creatorType ? "selected" : ""}>${escapeHtml(type)}</option>`).join("")}
              </select>
            </label>
          </div>
          <div class="classification-footer">
            <div class="tier-preview">自动量级：<strong id="classification-tier-preview">${escapeHtml(tier)}</strong></div>
            <div>
              <button type="button" class="secondary-button" data-classification-skip>暂时跳过</button>
              <button type="button" class="primary-button" data-classification-save>保存并下一位</button>
            </div>
          </div>
        </form>
      </div>
    `;
  }

  function renderBlacklist() {
    const rows = creators.filter((item) => item.isBlacklisted);
    $("#blacklist-list").innerHTML = rows.length ? rows.map((item) => `
      <article class="task-card blacklist-card">
        <div>
          <h3>${escapeHtml(item.name)} · ${escapeHtml(item.tier)}</h3>
          <p>${escapeHtml(item.blacklistReason || "未填写原因")}</p>
          <div class="task-meta">
            <span class="pill coral">黑名单</span>
            <span class="pill gray">${escapeHtml(item.creatorType || "未分类")}</span>
            <span class="pill gray">${escapeHtml(item.fansText || compact(item.fanCount))}</span>
          </div>
        </div>
        <div class="task-action">
          <button class="secondary-button small" data-clear-blacklist="${escapeHtml(item.id)}">移出黑名单</button>
        </div>
      </article>
    `).join("") : `<div class="empty-state">暂无黑名单博主。</div>`;
  }

  async function saveClassificationCreator(form) {
    if (!form || !form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form).entries());
    const nameKey = creatorKey(data.creatorName);
    const index = creators.findIndex((item) => item.id === data.id && creatorKey(item.name) === nameKey) >= 0
      ? creators.findIndex((item) => item.id === data.id && creatorKey(item.name) === nameKey)
      : creators.findIndex((item) => creatorKey(item.name) === nameKey);
    if (index < 0) {
      toast("没有找到当前达人，请重新选择");
      return;
    }
    const fanCount = fanCountFromText(data.fansText);
    if (!fanCount) {
      toast("请填写有效粉丝数量");
      return;
    }
    const profileLink = normalizeProfileLink(data.profileLink);
    if (!profileLink) {
      toast("未识别到有效主页链接，请重新粘贴");
      form.elements.profileLink.focus();
      return;
    }
    const pendingBeforeSave = pendingClassificationCreators();
    const currentIndex = pendingBeforeSave.findIndex((item) => item.id === data.id);
    const nextCreator = pendingBeforeSave[currentIndex + 1] || pendingBeforeSave[0] || null;
    creators[index] = {
      ...creators[index],
      profileLink,
      fansText: String(data.fansText || "").trim(),
      fanCount,
      tier: creatorTierByFans(fanCount),
      creatorType: String(data.creatorType || "").trim() || "未分类",
      updatedAt: new Date().toISOString(),
    };
    saveCreators();
    const confirmed=await flushServerSave();
    if(!confirmed){toast('修改尚未获服务器确认，请保留页面并查看同步状态');return;}
    const persistedNext = nextCreator && creatorKey(nextCreator.name) !== nameKey
      ? creators.find((item) => creatorKey(item.name) === creatorKey(nextCreator.name))
      : null;
    classificationCreatorId = persistedNext?.id || "";
    hydrateControls();
    renderCreators();
    $("#save-status").textContent = `达人资料已保存 ${new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`;
    toast("达人资料已保存，已进入下一位");
  }

  function filteredPlacements() {
    const query = $('#search-input')?.value.trim().toLowerCase() || '';
    const content = $('#content-filter')?.value || 'all';
    const result = $('#result-filter')?.value || 'all';
    const dataEntry = $('#data-entry-filter')?.value || 'all';
    const published = prUniqueRows(placements.filter(prPublished));
    const periodRows = ledgerPeriod === 'all' ? published : published.filter(item=>ledgerPeriod==='undated' ? !ledgerPeriodKey(item) : ledgerPeriodKey(item)===ledgerPeriod);
    return filterSelectedProduct(periodRows).filter(item => {
      const haystack = [item.creator,item.product,placementProductName(item),item.noteTitle,item.owner,item.notes,placementPlatform(item)].join(' ').toLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (content !== 'all' && item.contentType !== content) return false;
      if (result !== 'all' && feedbackType(item) !== result) return false;
      if (dataEntry === 'day7due' ? !isDay7ReviewDue(item) : dataEntry === 'young' ? !isPublishedWaitingForDay7(item) : dataEntry === 'check' ? Boolean(prReview(item).cycle) : dataEntry !== 'all' && prReview(item).key !== dataEntry) return false;
      return true;
    });
  }

  function ledgerNoProgressRecord(item) {
    if (item.status !== "待建联") return false;
    if (needsSampleShipment(item)) return false;
    if (String(item.publishedAt || "").trim() || publishDueDate(item)) return false;
    if (String(item.sampleDeliveredAt || "").trim() || sampleTrackingNumber(item)) return false;
    if (String(item.draftSubmittedAt || "").trim() || String(item.lastContactAt || "").trim()) return false;
    return progress(item.deliverableProgress).done === 0;
  }

  function ledgerCompletedRecord(item) {
    return item.status === "已发布" && hasPlacementPerformanceData(item);
  }

  function ledgerVisibleRecord(item) {
    return prPublished(item);
  }

  function publishedAge(item) {
    if (item.status !== "已发布" || !item.publishedAt) return NaN;
    return prAge(item);
  }

  function publishedAgeText(item) {
    if (item.status !== "已发布") return "";
    if (!item.publishedAt) return "已发布 · 实际日期未填";
    const age = publishedAge(item);
    return Number.isFinite(age) ? `已发布${age}天` : "已发布 · 日期待确认";
  }

  function missingMetricSort(a, b) {
    const dueA = isDay7ReviewDue(a);
    const dueB = isDay7ReviewDue(b);
    const ageA = Number.isFinite(publishedAge(a)) ? publishedAge(a) : -1;
    const ageB = Number.isFinite(publishedAge(b)) ? publishedAge(b) : -1;
    return Number(dueB) - Number(dueA) ||
      ageB - ageA ||
      String(b.publishedAt || b.agreedPublishAt || b.plannedAt || "").localeCompare(String(a.publishedAt || a.agreedPublishAt || a.plannedAt || ""));
  }

  function filledMetricSort(a, b) {
    const mode = $("#metric-sort")?.value || "time";
    if (mode === "likes") {
      return number(b.likes) - number(a.likes) ||
        number(b.saves) - number(a.saves) ||
        number(b.comments) - number(a.comments) ||
        String(b.publishedAt || b.agreedPublishAt || "").localeCompare(String(a.publishedAt || a.agreedPublishAt || ""));
    }
    return String(b.publishedAt || b.agreedPublishAt || b.plannedAt || "").localeCompare(String(a.publishedAt || a.agreedPublishAt || a.plannedAt || "")) ||
      number(b.likes) - number(a.likes);
  }

  function ledgerGroupHeader(title, count, note, tone = "gray") {
    return `
      <tr class="ledger-group-row ${tone}">
        <td colspan="8">
          <div class="ledger-group-title">
            <strong>${escapeHtml(title)}</strong>
            <span>${compact(count)} 条</span>
            <small>${escapeHtml(note)}</small>
          </div>
        </td>
      </tr>
    `;
  }

  function placementRow(item) {
    const values=calc(item), review=prReview(item), creator=creators.find(c=>creatorKey(c.name)===creatorKey(item.creator));
    const costStatus=placementCostStatus(item), cost=placementProductCost(item);
    const tone=review.qualifies?'teal':review.key==='check'?'coral':['missing','watching'].includes(review.key)?'amber':'gray';
    const title=escapeHtml(item.noteTitle || placementProductName(item)), noteLink=normalizeProfileLink(item.url);
    return `<tr>
      <td data-label="操作"><button class="secondary-button small" data-edit="${escapeHtml(item.id)}">编辑</button></td>
      <td data-label="达人与内容"><div class="cell-title"><div class="creator-name-line">${creator?.isBlacklisted?'<span class="blacklist-badge">黑名单</span>':''}<strong>${escapeHtml(item.creator)}</strong><span class="muted">${escapeHtml(item.owner || '负责人待补')}</span>${noteLink ? `<a class="published-note-link" href="${escapeHtml(noteLink)}" target="_blank" rel="noopener noreferrer" aria-label="查看 ${escapeHtml(item.creator)} 的笔记">查看笔记 ↗</a>` : '<span class="muted note-link-missing">笔记链接待补</span>'}</div>
        <div>${noteLink?`<a href="${escapeHtml(noteLink)}" target="_blank" rel="noopener noreferrer">${title}</a>`:title}</div>
        <span class="muted">${placementProductDisplay(item)}</span>
        <span class="muted">${escapeHtml(placementPlatform(item))} · 已发布 ${escapeHtml(item.publishedAt || '日期待补')}</span>
        <details class="row-details"><summary>查看明细</summary><div>约定发布：${escapeHtml(item.agreedPublishAt || '未填')}</div><div>快递：${escapeHtml(sampleTrackingNumber(item) || '未填')}</div><div>备注：${escapeHtml(item.notes || '未填')}</div><div>转化：${compact(item.leads)} 线索 / ${compact(item.orders)} 单 / ${money(item.gmv)}</div><div>${escapeHtml(feedbackReason(item))}</div>${conversionReviewDisplay(item,true)}<button class="text-button danger-text" data-remove="${escapeHtml(item.id)}">删除记录</button></details>
      </div></td>
      <td data-label="互动数据">${ledgerMetricsDisplay(item)}<details class="row-details"><summary>${prAge(item)>=7?'填写／更新7天数据':'填写当前数据'}</summary>${performanceReviewForm(item)}</details></td>
      <td data-label="PR 统计"><div class="cell-title"><span class="pill ${tone}">${review.label}</span><small class="${isDay7ReviewDue(item)?'danger-text':'muted'}">${escapeHtml(prDay7Label(item))}</small><small>${escapeHtml(prCycleLabel(review.cycle))}</small><small class="muted">${escapeHtml(prCycleNote(item))}</small>${review.key==='check'?`<small class="danger-text">${escapeHtml(placementInformationIssue(item) || '请核对实际发布日期')}</small>`:''}</div></td>
      <td data-label="费用"><strong>${money(values.spend + cost)}</strong>${costStatus.missing?'<small class="danger-text">含待核成本</small>':''}<details class="row-details"><summary>费用明细</summary><div>合作 ${money(item.fee)} / 其他 ${money(item.extraCost)}</div><div>产品 ${money(cost)}</div><small>${escapeHtml(costStatus.label)}</small></details></td>
    </tr>`;
  }

  function renderTable() {
    const rows=filteredPlacements().sort(filledMetricSort);
    renderPrSummary(rows);
    $('#placement-table').innerHTML=rows.length?rows.map(placementRow).join(''):'<tr><td colspan="5"><div class="empty-state">当前筛选下没有已发布记录。待发布合作请在“跟进任务”查看。</div></td></tr>';
  }

  function openCooperationRecords(product) {
    const groups=PromotionData.rankedProducts(placementsForCooperationPeriod(overviewPeriod),productCatalog,boardFilters);
    boardRecordIds=new Set(groups.filter(g=>product==='all'||g.product.id===product||g.product.name===product).flatMap(g=>g.recordIds));
    selectedProduct='all';ledgerPeriod='all';
    $('#search-input').value='';
    for(const selector of ['#content-filter','#result-filter','#data-entry-filter'])$(selector).value='all';
    switchView('followups');$('#followups-view').scrollIntoView({block:'start'});
  }

  function ledgerMetricValue(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return '—';
    return n >= 10000 ? `${Math.round(n / 1000) / 10}万` : compact(n);
  }

  function ledgerMetricsDisplay(item) {
    const reviewed = hasPlacementPerformanceData(item);
    const due = isDay7ReviewDue(item);
    const publishedDays = prAge(item);
    const note = reviewed
      ? item.performanceReviewedAt ? `已补录 ${String(item.performanceReviewedAt).slice(0, 10)}` : "已录入"
      : due ? "跟进任务待填" : Number.isFinite(publishedDays) ? `发布${publishedDays}天` : prPublished(item) ? "已发布 · 日期待补" : "未发布";
    return `
      <div class="ledger-metrics ${reviewed ? "" : "pending"}">
        <div class="ledger-metric"><span>赞</span><strong title="${escapeHtml(item.likes ?? '未填')}">${reviewed ? ledgerMetricValue(item.likes) : "—"}</strong></div>
        <div class="ledger-metric"><span>收藏</span><strong title="${escapeHtml(item.saves ?? '未填')}">${reviewed ? ledgerMetricValue(item.saves) : "—"}</strong></div>
        <div class="ledger-metric"><span>评论</span><strong title="${escapeHtml(item.comments ?? '未填')}">${reviewed ? ledgerMetricValue(item.comments) : "—"}</strong></div>
        <div class="metric-note">${escapeHtml(note)}</div>
      </div>
    `;
  }

  function sampleShipmentForm(item) {
    return `
      <form class="review-quick-form shipping-quick-form" data-shipment-form="${escapeHtml(item.id)}">
        <label class="shipping-check-line"><input data-shipment-field="shipped" type="checkbox" /> 已寄出</label>
        <label>快递单号<input data-shipment-field="sampleTrackingNumber" value="${escapeHtml(sampleTrackingNumber(item))}" maxlength="80" placeholder="填写单号" /></label>
        <button class="primary-button small" type="submit">保存单号</button>
      </form>
    `;
  }

  async function savePerformanceReview(form) {
    if (!form.reportValidity()) return;
    const id = form.dataset.reviewForm;
    const item = placements.find((placement) => placement.id === id);
    if (!item) return;
    const recordedAt=prDate(form.querySelector('[data-review-field="recordedAt"]')?.value), publishedAt=prDate(item.publishedAt);
    const values=Object.fromEntries(["likes","saves","comments"].map(field=>[field,form.querySelector(`[data-review-field="${field}"]`)?.value]));
    if (!publishedAt || !recordedAt || recordedAt<publishedAt || recordedAt>prToday() || !Object.values(values).every(prMetric)) {toast("请填写有效的发布日期、数据日期和非负整数数据");return;}
    // Preserve an existing verified milestone before replacing the current observation.
    const previousQualification=prQualification(item), previousDay7=prDay7Data(item);
    if (previousQualification) item.prQualifiedReview={...previousQualification};
    if (!item.prDay7Review && previousDay7) item.prDay7Review={publishedAt,...previousDay7};
    Object.entries(values).forEach(([field,value])=>item[field]=Number(value));
    item.performanceReviewedAt = recordedAt;
    if (item.likes>=200 && (!previousQualification || recordedAt<previousQualification.recordedAt)) item.prQualifiedReview={publishedAt,recordedAt,likes:item.likes};
    const isDay7=(Date.parse(recordedAt)-Date.parse(publishedAt))/86400000>=7;
    if (isDay7) item.prDay7Review={publishedAt,recordedAt,likes:item.likes,saves:item.saves,comments:item.comments};
    item.updatedAt = new Date().toISOString();
    savePlacements();
    syncCreatorsFromPlacements();
    if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
    renderAll();
    toast(isDay7?"7天数据已保存，PR统计已更新":"当前数据已保存；满7天仍需补填7天数据");
  }

  async function saveSampleShipment(form) {
    const id = form.dataset.shipmentForm;
    const item = placements.find((placement) => placement.id === id);
    if (!item) return;
    const trackingNumber = String(form.querySelector("[data-shipment-field='sampleTrackingNumber']")?.value || "").trim();
    if (!trackingNumber) {
      toast("请先填写快递单号");
      return;
    }
    item.sampleTrackingNumber = trackingNumber;
    item.sampleStatus = "已寄样";
    if (!["已签收", "脚本已确认", "等待发布", "已发布"].includes(item.status)) item.status = "已寄样";
    item.updatedAt = new Date().toISOString();
    savePlacements();
    syncCreatorsFromPlacements();
    renderAll();
    toast("单号已保存，状态已变成已寄样");
    syncServerInBackground();
  }


  function renderFeedback() {
    const rows = scopedPlacements();
    const groups = {
      scale: rows.filter((item) => feedbackType(item) === "scale"),
      optimize: rows.filter((item) => feedbackType(item) === "optimize"),
      pause: rows.filter((item) => feedbackType(item) === "pause"),
    };
    const pending = rows.filter((item) => item.status !== "已发布");
    $("#feedback-grid").innerHTML = `
      ${feedbackCard("可加投", groups.scale, "优先谈二次合作、同类达人扩量、评论区承接优化。")}
      ${feedbackCard("需优化", groups.optimize, "优先看首图、标题钩子、卖点清晰度和私信路径。")}
      ${feedbackCard("暂停观察", groups.pause, "暂缓同类达人扩量，复查人群匹配和内容交付质量。")}
      <article class="feedback-card full">
        <h2>本周执行提醒</h2>
        <ul>
          <li><strong>${pending.length} 条</strong>投放还在交付链路中，优先催脚本、寄样、发布时间和链接回收。</li>
          <li><strong>复盘口径</strong>建议统一为发布后 24 小时、72 小时、7 天三次记录，避免只看首日波动。</li>
          <li><strong>下一轮选人</strong>优先复制高收藏、高评论提问、高 ROAS 达人的人设与内容结构。</li>
        </ul>
      </article>
    `;
  }

  function feedbackCard(title, items, emptyText) {
    const body = items.length ? items.slice(0, 5).map((item) => `<li><strong>${escapeHtml(item.creator)}</strong>：${feedbackReason(item)}</li>`).join("") : `<li>${emptyText}</li>`;
    return `<article class="feedback-card"><h2>${title}</h2><ul>${body}</ul></article>`;
  }

  function renderAll() {
    renderPeriodControls();
    renderProductBoard();
    const view = $(".tab.active")?.dataset.view || "overview";
    if (view === "creators") renderCreators();
    else if (view === "followups") renderFollowups();
    else if (view === "placements") renderTable();
    else if (view === "feedback") renderFeedback();
    else {
      renderMetrics();renderBudgetPanel();renderMonthlyStats();renderAnnualTrend();renderStatusBoard();renderRanking();
    }
  }

  function fillSelect(selector, values, allLabel) {
    $$(selector).forEach((select) => {
      const current = select.value;
      const includeAll = select.id && allLabel;
      select.innerHTML = `${includeAll ? `<option value="all">${allLabel}</option>` : ""}${values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
      if (values.includes(current) || current === "all") select.value = current;
    });
  }

  function hydrateControls() {
    fillSelect("[name='status']", statuses, "全部状态");
    fillSelect("[name='sampleStatus']", sampleStatuses);
    fillSelect("[name='draftStatus']", draftStatuses);
    fillSelect("#creator-form [name='creatorType']", creatorTypeOptions());
    fillSelect("#creator-form [name='outreachStatus']", creatorOutreachStatuses);
    fillSelect("#creator-type-filter", creatorTypeOptions(), "全部类型");
    fillSelect("#content-filter", contentTypes, "全部类型");
    fillSelect("[name='platform']", platformOptions);
    fillWholesaleProductSelect();
    $("#creator-type-list").innerHTML = creatorTypeOptions().map((type) => `<option value="${escapeHtml(type)}"></option>`).join("");
    $("#creator-name-list").innerHTML = creators.map((creator) => `<option value="${escapeHtml(creator.name)}" label="${escapeHtml(`${creator.creatorType || "未分类"} · ${creator.fansText || compact(creator.fanCount)}`)}"></option>`).join("");
  }

  function productOptionLabel(product) {
    return product.code ? `${product.code} · ${product.name}` : product.name;
  }

  function productSegments(value) {
    return String(value || "").split(/[、,，+]/).map((item) => item.trim()).filter(Boolean);
  }

  function productLookupKey(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/[·•・：:;；,，、()（）【】\[\]_\-—–]/g, "");
  }

  function productsFromProductText(value) {
    return PromotionData.resolvePlacement({product:value},productCatalog).products;
  }

  function uniqueProducts(products) {
    return Array.from(new Map(products.filter(Boolean).map((product) => [product.id, product])).values());
  }

  function fillWholesaleProductSelect() {
    renderProductPickerOptions();
  }

  function selectedWholesaleProductsFromForm() {
    const form = $("#placement-form");
    if (!form) return [];
    const byText = productsFromProductText(form.elements.product?.value || "");
    const ids = productSegments(form.elements.productIds?.value || "");
    const byId = ids.map(findCatalogProduct).filter(Boolean);
    return uniqueProducts([...byId, ...byText]);
  }

  function updatePlacementProductCostDisplay() {
    const form = $("#placement-form");
    if (!form?.elements.productCostDisplay) return;
    const products = selectedWholesaleProductsFromForm();
    const quantity = sampleQuantity({ sampleQuantity: form.elements.sampleQuantity?.value || 1 });
    const cost = productsCostTotal(products, quantity);
    const missing = products.filter((product) => !productUnitCost(product)).length;
    form.elements.productCostDisplay.value = products.length
      ? `${cost ? money(cost) : "成本未连接"}${quantity > 1 ? `（每个产品 ${quantity} 件）` : ""}${missing ? `，${missing} 个缺真实成本` : ""}`
      : "未关联订货产品";
  }

  function renderProductPickerOptions() {
    const menu = $("#product-picker-menu");
    const list = $("#product-picker-options");
    const search = $("#product-picker-search");
    if (!menu || !list) return;
    const selectedIds = new Set(selectedWholesaleProductsFromForm().map((product) => product.id));
    const query = String(search?.value || "").trim().toLowerCase();
    const rows = productCatalog.filter((product) => {
      if (!query) return true;
      return `${product.code} ${product.name} ${product.category}`.toLowerCase().includes(query);
    }).slice(0, 80);
    list.innerHTML = rows.length ? rows.map((product) => {
      const selected = selectedIds.has(product.id);
      return `
        <button type="button" class="product-picker-option ${selected ? "selected" : ""}" data-product-option="${escapeHtml(product.id)}">
          <span class="checkmark">${selected ? "✓" : ""}</span>
          <span>
            <strong>${escapeHtml(productOptionLabel(product))}</strong>
            <small>${escapeHtml(product.category || "未分类")} · ${escapeHtml(product.status || "需确认")}${currentUser?.role==='admin'?` · 成本 ${escapeHtml(productCostLabel(product))}`:''}</small>
          </span>
        </button>
      `;
    }).join("") : `<div class="product-picker-empty">没有匹配产品，可直接手动填写。</div>`;
  }

  function toggleProductInForm(productId) {
    const form = $("#placement-form");
    const product = findCatalogProduct(productId);
    if (!product) return;
    const previous = selectedWholesaleProductsFromForm();
    const manualSegments = manualProductSegmentsFromText(form.elements.product?.value || "", previous);
    const current = new Map(previous.map((item) => [item.id, item]));
    if (current.has(product.id)) current.delete(product.id);
    else current.set(product.id, product);
    applyWholesaleProductsToForm([...current.values()], { manualSegments });
    renderProductPickerOptions();
  }

  function setProductPickerOpen(open) {
    const menu = $("#product-picker-menu");
    if (!menu) return;
    if (open) renderProductPickerOptions();
    menu.hidden = !open;
  }

  function applyWholesaleProductsToForm(products = [], options = {}) {
    const form = $("#placement-form");
    const link = $("#product-stock-link");
    const updateProductText = options.updateProductText !== false;
    const selected = products.filter(Boolean);
    const manualSegments = updateProductText
      ? Array.isArray(options.manualSegments)
        ? options.manualSegments
        : manualProductSegmentsFromText(form.elements.product?.value || "", selected)
      : [];
    const ids = selected.map((product) => product.id);
    const codes = selected.map((product) => product.code).filter(Boolean);
    const categories = Array.from(new Set(selected.map((product) => product.category).filter(Boolean)));
    const statusesForProducts = Array.from(new Set(selected.map((product) => product.status).filter(Boolean)));
    form.elements.productId.value = ids[0] || "";
    form.elements.productIds.value = ids.join(",");
    form.elements.productCode.value = codes[0] || "";
    form.elements.productCodes.value = codes.join(",");
    form.elements.productCategory.value = categories.join(" / ");
    form.elements.productStatus.value = statusesForProducts.join(" / ");
    form.elements.productStatusDisplay.value = selected.length ? selected.map((product) => `${product.code || product.name}：${product.status || "需确认"}`).join("；") : "";
    form.elements.productUrl.value = selected.length === 1 ? productUrl(selected[0]) : "";
    if (updateProductText) form.elements.product.value = productTextFromSelection(selected, manualSegments);
    updatePlacementProductCostDisplay();
    renderDuplicateCooperationWarning();
    if (link) {
      link.href = selected.length === 1 ? productUrl(selected[0]) : WHOLESALE_PORTAL_URL;
      link.textContent = selected.length === 1
        ? `打开订货站查看库存：${selected[0].code || selected[0].name}`
        : selected.length > 1
          ? `打开订货站查看库存：已选 ${selected.length} 件产品`
          : "打开订货站查看库存";
    }
  }

  function updatePublicationFields(form) {
    const linkInput = form?.elements?.url;
    if (!linkInput) return;
    const link = normalizeProfileLink(linkInput.value);
    const date = String(form.elements.publishedAt?.value || '').trim();
    linkInput.setCustomValidity?.(linkInput.value.trim() && !link ? '请填写有效的笔记网址或包含网址的分享文案' : '');
    if (link || date) form.elements.status.value = '已发布';
    const hint = $('#publication-status-hint');
    if (hint) hint.textContent = link || form.elements.status.value === '已发布'
      ? date ? '已发布；保存后按实际日期计算 7 天。' : '已发布 · 发布日期待补。补齐日期后计算 7 天，保存后生效。'
      : '填写笔记链接后自动标为已发布，保存记录后生效；实际日期可以稍后补。';
  }

  function openForm(item = null) {
    const dialog = $("#placement-dialog");
    const form = $("#placement-form");
    form.reset();
    if (pendingPlacementDeletion) { toast("上一条删除仍在等待服务器确认，请先查看同步状态"); return; }
    $("#placement-delete-confirm").hidden = true;
    $("[data-delete]", form).disabled = false;
    $("[type='submit']", form).disabled = false;
    const feedback = $("[data-dialog-status]", dialog);
    if (feedback) feedback.textContent = "";
    hydrateControls();
    $("[data-delete]", form).style.visibility = item ? "visible" : "hidden";
    if (item) {
      Object.entries(item).forEach(([key, value]) => {
        if (form.elements[key] && key !== "conversionMethods") form.elements[key].value = value;
      });
      form.elements.sampleTrackingNumber.value = sampleTrackingNumber(item);
      form.elements.requiresDraftReview.value = needsDraftReview(item) ? "yes" : "no";
      form.elements.sampleQuantity.value = sampleQuantity(item);
      applyWholesaleProductsToForm(placementProducts(item));
    } else {
      form.elements.id.value = "";
      form.elements.owner.value = currentUser?.name || currentUser?.username || "";
      form.elements.status.value = "待建联";
      form.elements.platform.value = "小红书";
      form.elements.sampleStatus.value = "待寄样";
      form.elements.draftStatus.value = "未申请";
      form.elements.requiresDraftReview.value = "yes";
      form.elements.deliverableProgress.value = "0/1";
      form.elements.followUpCount.value = 0;
      form.elements.plannedAt.value = "";
      form.elements.sampleQuantity.value = 1;
      applyWholesaleProductsToForm([]);
    }
    form.querySelectorAll('[name="conversionMethods"]').forEach(el=>{el.checked=(item?.conversionMethods||[]).includes(el.value);});
    updatePublicationFields(form);
    $('#placement-conversion-review').innerHTML = item && (prPublished(item) || item.conversionReview) ? conversionReviewDisplay(item) : '';
    renderDuplicateCooperationWarning();
    dialog.showModal();
  }

  function openCreatorForm(item) {
    const dialog = $("#creator-dialog");
    const form = $("#creator-form");
    form.reset();
    hydrateControls();
    $("#creator-dialog-title").textContent = item ? "编辑达人" : "新增达人";
    form.elements.id.value = item?.id || "";
    form.elements.name.value = item?.name || "";
    form.elements.creatorType.value = item?.creatorType || "未分类";
    if (form.elements.creatorTypeCustom) form.elements.creatorTypeCustom.value = "";
    form.elements.fansText.value = item ? item.fansText || (item.fanCount ? compact(item.fanCount) : "") : "";
    form.elements.email.value = item?.email || "";
    form.elements.wechat.value = item?.wechat || "";
    form.elements.outreachStatus.value = item ? creatorOutreachStatus(item) : "待建联";
    form.elements.profileLink.value = item?.profileLink || "";
    form.elements.creatorTags.value = creatorTagList(item?.creatorTags || item?.tags || "").join("、");
    form.elements.collaboratedProductsManual.value = item?.collaboratedProductsManual || "";
    const autoProducts = item ? Array.from(new Set(creatorPlacementProducts(item.name))) : [];
    $("#creator-auto-products").innerHTML = autoProducts.length
      ? autoProducts.map((product) => `<span class="pill gray">${escapeHtml(product)}</span>`).join("")
      : `<span class="muted">暂无台账合作产品</span>`;
    form.elements.contactAddress.value = item?.contactAddress || "";
    form.elements.isBlacklisted.checked = Boolean(item?.isBlacklisted);
    form.elements.blacklistReason.value = item?.blacklistReason || "";
    dialog.showModal();
  }

  function formToCreator(form) {
    const data = Object.fromEntries(new FormData(form).entries());
    const current = creators.find((item) => item.id === data.id) || {};
    const fansText = String(data.fansText || "").trim();
    const fanCount = fanCountFromText(fansText);
    const creatorType = String(data.creatorTypeCustom || data.creatorType || "").trim() || "未分类";
    return {
      ...current,
      id: data.id || current.id || creatorId(data.name),
      name: String(data.name || "").trim() || "未命名达人",
      creatorType,
      fansText,
      fanCount,
      tier: creatorTierByFans(fanCount),
      email: String(data.email || "").trim(),
      wechat: String(data.wechat || "").trim(),
      outreachStatus: String(data.wechat || "").trim() ? "已加微信" : String(data.outreachStatus || "待建联").trim(),
      profileLink: String(data.profileLink || "").trim(),
      creatorTags: creatorTagList(data.creatorTags),
      collaboratedProductsManual: productTextList(data.collaboratedProductsManual).join("、"),
      contactAddress: String(data.contactAddress || "").trim(),
      isBlacklisted: form.elements.isBlacklisted.checked,
      blacklistReason: String(data.blacklistReason || "").trim(),
      createdAt: current.createdAt || current.addedAt || (current.id ? "" : new Date().toISOString()),
      updatedAt: new Date().toISOString(),
    };
  }

  function applyCreatorToPlacementForm(name) {
    const creator = creators.find((item) => creatorKey(item.name) === creatorKey(name));
    if (!creator) return;
    const form = $("#placement-form");
    const type = creator.creatorType && creator.creatorType !== "未分类" ? creator.creatorType : "";
    form.elements.creatorTier.value = [type, creator.tier].filter(Boolean).join(" / ") || "未分类";
    if (creator.wechat && !form.elements.contactMethod.value) form.elements.contactMethod.value = creator.wechat;
  }

  function formToPlacement(form) {
    const formData = new FormData(form);
    const input = Object.fromEntries(formData.entries());
    const current = placements.find((item) => item.id === input.id) || {};
    const data = {...current, ...input};
    data.conversionMethods = formData.getAll('conversionMethods');
    if (!current.id) {
      data.owner = currentUser?.name || currentUser?.username || '';
      data.ownerId = currentUser?.id || '';
      data.ownerUsername = currentUser?.username || '';
    } else {
      for (const key of ['owner','ownerId','ownerUsername']) {
        if (Object.hasOwn(current,key)) data[key]=current[key]; else delete data[key];
      }
    }
    const selectedProducts = selectedWholesaleProductsFromForm();
    data.sampleStatus = data.sampleStatus || current.sampleStatus || "待寄样";
    data.sampleDeliveredAt = data.sampleDeliveredAt || current.sampleDeliveredAt || "";
    data.deliverableProgress = data.deliverableProgress || current.deliverableProgress || "0/1";
    data.requiresDraftReview = data.requiresDraftReview || current.requiresDraftReview || "yes";
    data.draftStatus = data.draftStatus || current.draftStatus || "未申请";
    data.draftSubmittedAt = data.draftSubmittedAt || current.draftSubmittedAt || "";
    data.lastContactAt = data.lastContactAt || current.lastContactAt || "";
    data.creatorResponse = data.creatorResponse || current.creatorResponse || "";
    data.plannedAt = data.agreedPublishAt || "";
    data.followUpCount = data.followUpCount || current.followUpCount || 0;
    ["fee", "extraCost", "sampleQuantity", "followUpCount"].forEach((key) => {
      data[key] = number(data[key]);
    });
    data.sampleTrackingNumber = sampleTrackingNumber(data);
    if (data.sampleTrackingNumber) {
      if (!["已签收", "无需寄样"].includes(data.sampleStatus)) data.sampleStatus = "已寄样";
      if (!["已签收", "脚本已确认", "等待发布", "已发布"].includes(data.status)) data.status = "已寄样";
    }
    data.sampleQuantity = sampleQuantity(data);
    data.productIds = selectedProducts.map((product) => product.id);
    data.productCodes = selectedProducts.map((product) => product.code).filter(Boolean);
    data.productId = data.productIds[0] || "";
    data.productCode = data.productCodes[0] || "";
    data.productCategory = Array.from(new Set(selectedProducts.map((product) => product.category).filter(Boolean))).join(" / ");
    data.productStatus = Array.from(new Set(selectedProducts.map((product) => product.status).filter(Boolean))).join(" / ");
    data.productUrl = selectedProducts.length === 1 ? productUrl(selectedProducts[0]) : "";
    const oldIds = Array.isArray(current.productIds) ? current.productIds : [current.productId].filter(Boolean);
    if (current.id && !selectedProducts.length && input.product === current.product) {
      for (const key of ['productId','productIds','productCode','productCodes','productCategory','productStatus','productUrl']) if (Object.hasOwn(current,key)) data[key]=current[key];
    }
    const missingCost = selectedProducts.some(product => !product.costConnected || PromotionData.amount(product.unitCost)===null) || manualProductSegmentsFromText(data.product,selectedProducts).length>0;
    data.productCostSnapshot = missingCost ? 0 : productsCostTotal(selectedProducts, data.sampleQuantity);
    data.productCostConnected = selectedProducts.length > 0 && !missingCost;
    data.productCostSource = data.productCostConnected ? "订货后台真实成本" : "";
    const sameSelection = JSON.stringify([...(data.productIds||[])].sort()) === JSON.stringify([...oldIds].sort()) && data.sampleQuantity === sampleQuantity(current);
    if (current.id && (current.productCostConnected || sameSelection && (!data.productCostConnected || currentUser?.role !== 'admin'))) {
      for (const key of ['productCostSnapshot','productCostConnected','productCostSource']) {
        if (Object.hasOwn(current,key)) data[key]=current[key]; else delete data[key];
      }
    }
    data.product = productTextFromSelection(selectedProducts, manualProductSegmentsFromText(data.product, selectedProducts));
    if(current.id&&current.product!==data.product&&!current.productOriginal)data.productOriginal=current.product;
    data.creatorTier = form.elements.creatorTier.value || data.creatorTier || "";
    data.platform = placementPlatform(data);
    data.url = normalizeProfileLink(data.url) || String(data.url || "").trim();
    data.status = normalizePlacementStatus(data.status, data);
    data.id = data.id || uid();
    data.createdAt = current.createdAt || today();
    data.updatedAt = new Date().toISOString();
    return data;
  }

  function toast(message) {
    const node = $("#toast");
    node.textContent = message;
    $$("dialog[open] [data-dialog-status]").forEach(el => { el.textContent = message; });
    node.classList.add("show");
    setTimeout(() => node.classList.remove("show"), 1800);
  }

  function buildReport() {
    const rows = scopedPlacements();
    const published = rows.filter((item) => item.status === "已发布");
    const cooperationSpend = rows.reduce((sum, item) => sum + calc(item).spend, 0);
    const productCost = rows.reduce((sum, item) => sum + placementProductCost(item), 0);
    const spend = cooperationSpend + productCost;
    const gmv = rows.reduce((sum, item) => sum + number(item.gmv), 0);
    const scale = rows.filter((item) => feedbackType(item) === "scale");
    const optimize = rows.filter((item) => feedbackType(item) === "optimize");
    const pause = rows.filter((item) => feedbackType(item) === "pause");
    const urgent = followupTasks().filter((item) => item.task.priority !== "暂无").slice(0, 5);
    return [
      `小红书媒介投放复盘${selectedProduct === "all" ? "" : `｜${selectedProduct}`}`,
      `投放记录：${rows.length} 条，已发布：${published.length} 条`,
      `总花费：${money(spend)}（合作/履约 ${money(cooperationSpend)}，产品成本 ${money(productCost)}），GMV：${money(gmv)}，总 ROAS：${spend ? ratio(gmv / spend) : "无"}`,
      `今日跟进：${urgent.map((item) => `${item.creator}（${item.task.priority}）`).join("、") || "暂无"}`,
      `可加投：${scale.map((item) => item.creator).join("、") || "暂无"}`,
      `需优化：${optimize.map((item) => item.creator).join("、") || "暂无"}`,
      `暂停观察：${pause.map((item) => item.creator).join("、") || "暂无"}`,
      "下一步：优先复制高 ROAS 达人的内容结构；中段数据优化首图、标题和私信承接；低互动低转化达人暂停扩量。",
    ].join("\n");
  }

  function buildFollowupReport() {
    const tasks = [...followupTasks().filter((item) => item.task.priority !== "暂无"), ...conversionTasks()];
    return [
      "小红书媒介今日跟进清单",
      `需跟进：${tasks.length} 项（转化核查与7天数据分别跟进）`,
      ...tasks.map((item, index) => `${index + 1}. ${item.creator}｜${item.product}｜${item.task.priority}｜${item.task.reason}｜${item.task.action}`),
    ].join("\n");
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      const next = text[index + 1];
      if (char === '"' && quoted && next === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = !quoted;
      } else if (char === "," && !quoted) {
        row.push(cell);
        cell = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && next === "\n") index += 1;
        row.push(cell);
        if (row.some((value) => value.trim())) rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += char;
      }
    }
    row.push(cell);
    if (row.some((value) => value.trim())) rows.push(row);
    return rows;
  }

  function csvValue(value) {
    const text = String(value ?? "");
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  function downloadText(filename, text, type = "text/plain") {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  const csvHeaders = ["达人昵称", "达人主页", "联系方式", "达人类型", "订货站产品ID", "产品货号", "产品/活动", "平台", "内容类型", "负责人", "投放状态", "样品状态", "快递单号", "样品签收日期", "内容进度", "约定发布日期", "稿件申请状态", "稿件申请日期", "上次联系日期", "跟进次数", "达人回复", "计划发布时间", "实际发布时间", "合作费", "样品/履约成本", "样品数量", "产品成本快照", "曝光", "阅读/点击", "点赞", "收藏", "评论", "分享", "新增私信/线索", "成交单数", "GMV", "笔记链接", "笔记标题", "备注"];

  function buildCsvTemplate() {
    const example = ["小红书达人A", "https://www.xiaohongshu.com/user/profile/example", "小红书私信", "KOC", "", "", "新品试用", "小红书", "测评种草", "Chloe", "已签收", "已签收", "SF1234567890", today(), "0/1", today(), "未申请", "", today(), "0", "已确认收到", today(), "", "1200", "150", "1", "", "", "", "", "", "", "", "", "", "", "", "新品试用真实测评", "样品已签收，等待发布时间"];
    return [csvHeaders, example].map((row) => row.map(csvValue).join(",")).join("\n");
  }

  function rowToPlacement(row) {
    const get = (...names) => {
      for (const name of names) {
        if (row[name] !== undefined && row[name] !== "") return row[name];
      }
      return "";
    };
    const productIds = String(get("订货站产品ID", "productId", "productIds")).split(",").map((item) => item.trim()).filter(Boolean);
    const productCodes = String(get("产品货号", "productCode", "productCodes")).split(",").map((item) => item.trim()).filter(Boolean);
    const trackingNumber = get("快递单号", "物流单号", "运单号", "sampleTrackingNumber", "trackingNumber", "expressNo", "logisticsNo");
    const sampleStatus = trackingNumber ? "已寄样" : (get("样品状态", "Sample shipping status", "sampleStatus") || "未寄样");
    return {
      id: uid(),
      creator: get("达人昵称", "Creator username", "creator"),
      creatorProfile: get("达人主页", "Creator profile link", "profileLink"),
      contactMethod: get("联系方式", "Contact method", "contactMethod"),
      creatorTier: get("达人类型", "creatorTier") || "KOC",
      productId: productIds[0] || "",
      productIds,
      productCode: productCodes[0] || "",
      productCodes,
      product: get("产品/活动", "Product", "product"),
      platform: placementPlatform({ platform: get("平台", "platform") }),
      contentType: get("内容类型", "contentType") || "测评种草",
      owner: get("负责人", "owner") || "Chloe",
      status: normalizePlacementStatus(get("投放状态", "Current status", "status") || "待建联", {
        publishedAt: get("实际发布时间", "First video posted date", "publishedAt"),
        url: get("笔记链接", "url"),
        sampleStatus,
        sampleTrackingNumber: trackingNumber,
      }),
      sampleStatus,
      sampleTrackingNumber: trackingNumber,
      sampleDeliveredAt: get("样品签收日期", "Sample delivered date", "sampleDeliveredAt"),
      deliverableProgress: get("内容进度", "Video progress", "deliverableProgress") || "0/1",
      agreedPublishAt: get("约定发布日期", "Agreed publish date", "agreedPublishAt"),
      draftStatus: get("稿件申请状态", "Draft status", "draftStatus") || "未申请",
      draftSubmittedAt: get("稿件申请日期", "Draft submitted date", "draftSubmittedAt"),
      lastContactAt: get("上次联系日期", "Last contact date", "lastContactAt"),
      followUpCount: number(get("跟进次数", "Last follow-up count", "followUpCount")),
      creatorResponse: get("达人回复", "Last creator response", "creatorResponse"),
      plannedAt: get("计划发布时间", "plannedAt"),
      publishedAt: get("实际发布时间", "First video posted date", "publishedAt"),
      fee: number(get("合作费", "fee")),
      extraCost: number(get("样品/履约成本", "extraCost")),
      sampleQuantity: sampleQuantity({ sampleQuantity: get("样品数量", "sampleQuantity") || 1 }),
      productCostSnapshot: number(get("产品成本快照", "productCostSnapshot")),
      exposure: number(get("曝光", "exposure")),
      clicks: number(get("阅读/点击", "clicks")),
      likes: number(get("点赞", "likes")),
      saves: number(get("收藏", "saves")),
      comments: number(get("评论", "comments")),
      shares: number(get("分享", "shares")),
      leads: number(get("新增私信/线索", "leads")),
      orders: number(get("成交单数", "orders")),
      gmv: number(get("GMV", "gmv")),
      url: get("笔记链接", "url"),
      noteTitle: get("笔记标题", "noteTitle"),
      notes: get("备注", "Notes", "notes"),
    };
  }

  function bindEvents() {
    $$(".tab").forEach((tab) => {
      tab.addEventListener("click", () => switchView(tab.dataset.view));
    });
    $$("[data-view-jump]").forEach((button) => {
      button.addEventListener("click", () => switchView(button.dataset.viewJump));
    });
    $("#sync-cloud")?.addEventListener("click", async () => {
      $("#save-status").textContent = "正在读取云端数据...";
      const ok = await loadServerState({ force: true });
      toast(ok ? "云端数据已刷新" : "云端暂时连接不上");
    });
    $("#followup-summary")?.addEventListener("click", (event) => {
      const targetId = event.target.closest("[data-jump-target]")?.dataset.jumpTarget;
      if (!targetId) return;
      document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $$("[data-open='placement-dialog']").forEach((button) => {
      button.addEventListener("click", () => openForm());
    });
    $$("[data-close='placement-dialog']").forEach((button) => {
      button.addEventListener("click", () => $("#placement-dialog").close());
    });
    $$("[data-close='creator-dialog']").forEach((button) => {
      button.addEventListener("click", () => $("#creator-dialog").close());
    });
    $$("[data-close='brief-dialog']").forEach((button) => {
      button.addEventListener("click", () => $("#brief-dialog").close());
    });
    $$("[data-close='outreach-dialog']").forEach((button) => {
      button.addEventListener("click", () => $("#outreach-dialog").close());
    });
    $$("[data-close='wechat-dialog']").forEach((button) => {
      button.addEventListener("click", () => $("#wechat-dialog").close());
    });
    $("#placement-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (pendingPlacementDeletion) { toast("删除仍待服务器确认，请勿重复保存这条记录"); return; }
      updatePublicationFields(event.currentTarget);
      if (event.currentTarget.reportValidity && !event.currentTarget.reportValidity()) return;
      const next = formToPlacement(event.currentTarget);
      const index = placements.findIndex((item) => item.id === next.id);
      if (index >= 0) placements[index] = next;
      else placements.unshift(next);
      syncCreatorsFromPlacements({rows: [next]});
      $("#placement-dialog").close();
      renderAll();
      toast("正在提交投放记录，等待服务器确认");
      syncServerInBackground();
    });
    $("[data-delete]").addEventListener("click", () => requestPlacementDeletion($("#placement-form").elements.id.value));
    $("#placement-delete-confirm").addEventListener("click", event => {
      if (event.target.closest("[data-confirm-placement-delete]")) deletePlacement($("#placement-form").elements.id.value);
      if (event.target.closest("[data-cancel-placement-delete]")) $("#placement-delete-confirm").hidden = true;
    });
    $("#placement-form").addEventListener("click", (event) => {
      const placementId = event.target.closest("[data-duplicate-placement]")?.dataset.duplicatePlacement;
      if (!placementId) return;
      const record = placements.find((item) => item.id === placementId);
      if (record) openForm(record);
    });
    $("#open-placement-brief").addEventListener("click", openPlacementFormBrief);
    $("#download-placement-brief-image").addEventListener("click", downloadPlacementFormBriefImage);
    $("#placement-table").addEventListener("click", async (event) => {
      const editId = event.target.closest("[data-edit]")?.dataset.edit;
      const removeId = event.target.closest("[data-remove]")?.dataset.remove;
      if (editId) openForm(placements.find((item) => item.id === editId));
      if (removeId) requestPlacementDeletion(removeId);
    });
    $("#followup-list").addEventListener("click", (event) => {
      const editId = event.target.closest("[data-edit]")?.dataset.edit;
      if (editId) openForm(placements.find((item) => item.id === editId));
    });
    $("#followup-list").addEventListener("change", async event => {
      if (event.target.id === 'conversion-owner-filter') {conversionOwnerScope=event.target.value;renderFollowups();return;}
      const conversionPanel = event.target.closest('[data-conversion-check]');
      if (conversionPanel && event.target.matches('[data-conversion-method]')) {await saveConversionCheck(conversionPanel);return;}
      const item = event.target.closest("[data-followup-select]");
      const group = event.target.closest("[data-followup-group]");
      if (item) selectFollowups([item.dataset.followupSelect], item.checked);
      if (group) selectFollowups(followupGroups.get(group.dataset.followupGroup) || [], group.checked);
    });
    $("#followup-select-all").addEventListener("change", event => selectFollowups([...followupGroups.values()].flat(), event.target.checked));
    $("#followup-clear-selection").addEventListener("click", () => selectFollowups([...selectedFollowupIds], false));
    $("#followup-delete-selected").addEventListener("click", requestBulkPlacementDeletion);
    $("#followup-confirm-delete").addEventListener("click", () => deletePlacements(confirmedBulkIds, true));
    $$('[data-close="followup-delete-dialog"]').forEach(button => button.addEventListener("click", () => $("#followup-delete-dialog").close()));
    $("#followup-list").addEventListener("submit", async (event) => {
      const form = event.target.closest("[data-review-form]");
      const shipmentForm = event.target.closest("[data-shipment-form]");
      if (!form && !shipmentForm) return;
      event.preventDefault();
      if (form) await savePerformanceReview(form);
      if (shipmentForm) await saveSampleShipment(shipmentForm);
    });
    $('#placement-table').addEventListener('submit', async event => {
      const form = event.target.closest('[data-review-form]');
      if (!form) return; event.preventDefault(); await savePerformanceReview(form);
    });
    $('#placement-table').addEventListener('change', async event => {
      const panel = event.target.closest('[data-conversion-check]');
      if (panel && event.target.matches('[data-conversion-method]')) await saveConversionCheck(panel);
    });
    $("#overview-period").addEventListener("change", (event) => {
      overviewPeriod = event.target.value;
      renderAll();
    });
    $("#ledger-period").addEventListener("change", (event) => {
      ledgerPeriod = event.target.value;
      boardRecordIds = null; selectedProduct = "all";
      renderAll();
    });
    $('#ledger-month-toggle').addEventListener('click', () => setLedgerPeriodMode(ledgerPeriodMode === 'month' ? 'cycle' : 'month'));
    $("#budget-panel").addEventListener("change", (event) => {
      if (event.target.id !== "monthly-budget-input" || !/^\d{4}-\d{2}$/.test(overviewPeriod)) return;
      monthlyBudgets[overviewPeriod] = number(event.target.value);
      saveMonthlyBudgets();
      renderBudgetPanel();
    });
    ["search-input", "content-filter", "result-filter", "data-entry-filter", "metric-sort"].forEach((id) => {
      $(`#${id}`).addEventListener("input", renderTable);
    });
    let creatorSearchTimer;
    ["creator-search", "creator-type-filter", "creator-tier-filter", "creator-outreach-filter", "creator-added-filter", "creator-contact-filter", "creator-sort"].forEach((id) => {
      $(`#${id}`).addEventListener("input", () => {
        creatorPage = 1; clearTimeout(creatorSearchTimer);
        if (id === "creator-added-filter" && ['today', 'yesterday', '7days'].includes($('#creator-added-filter').value)) $('#creator-sort').value = 'created';
        if (id === "creator-search") creatorSearchTimer = setTimeout(renderCreators, 150);
        else renderCreators();
      });
    });
    $("#creator-pagination").addEventListener("click", event => {
      const button = event.target.closest("[data-creator-page]");
      if (!button || button.disabled) return;
      creatorPage += Number(button.dataset.creatorPage);renderCreators();
    });
    $('#ranking-search').addEventListener('input',event=>{boardFilters.search=event.target.value;renderProductBoard();});
    $('#ranking-category').addEventListener('change',event=>{boardFilters.category=event.target.value;renderProductBoard();});
    $('#ranking-stage').addEventListener('change',event=>{boardFilters.stage=event.target.value;renderProductBoard();});
    $('#manage-promotion-skus').onclick=()=>openPromotionCatalog();
    $('#clear-ranking-filter').onclick=()=>{boardRecordIds=null;selectedProduct='all';renderAll();};
    const toggle=$('#sidebar-toggle');
    let collapsed=window.innerWidth<760;try{const saved=localStorage.getItem('xhs-sidebar-collapsed');if(saved!==null)collapsed=saved==='1';}catch{}
    const applySidebar=()=>{document.body.classList.toggle('sidebar-collapsed',collapsed);toggle.setAttribute('aria-expanded',String(!collapsed));toggle.textContent=collapsed?'☰ 展开菜单':'‹ 收起菜单';};
    toggle.onclick=()=>{collapsed=!collapsed;try{localStorage.setItem('xhs-sidebar-collapsed',collapsed?'1':'0');}catch{}applySidebar();};applySidebar();
    $("#product-board").addEventListener("click", (event) => {
      if (event.target.closest("a")) return;
      const skuButton=event.target.closest("[data-edit-promo-sku]");
      if(skuButton){openPromotionCatalog(skuButton.dataset.editPromoSku);return;}
      const recordsButton = event.target.closest("[data-cooperation-records]");
      if (recordsButton) { openCooperationRecords(recordsButton.dataset.cooperationRecords); return; }
      const chip = event.target.closest("[data-product]");
      if (!chip) return;
      selectedProduct = chip.dataset.product;
      renderAll();
    });
    $("#placement-form [name='product']").addEventListener("focus", () => {
      setProductPickerOpen(true);
    });
    $("#placement-form [name='product']").addEventListener("change", (event) => {
      const exactProducts = productsFromProductText(event.target.value);
      if (exactProducts.length) applyWholesaleProductsToForm(exactProducts);
      else {
        updatePlacementProductCostDisplay();
        renderDuplicateCooperationWarning();
      }
    });
    for (const name of ['url', 'publishedAt', 'status']) {
      for (const eventName of ['input', 'change']) {
        $(`#placement-form [name='${name}']`).addEventListener(eventName, () => updatePublicationFields($('#placement-form')));
      }
    }
    $("#placement-form [name='product']").addEventListener("input", renderDuplicateCooperationWarning);
    $("#placement-form [name='sampleQuantity']").addEventListener("input", () => {
      updatePlacementProductCostDisplay();
      renderDuplicateCooperationWarning();
    });
    $("#placement-form [name='sampleTrackingNumber']").addEventListener("input", (event) => {
      if (!String(event.target.value || "").trim()) return;
      const form = $("#placement-form");
      if (!["已签收", "无需寄样"].includes(form.elements.sampleStatus.value)) form.elements.sampleStatus.value = "已寄样";
      if (!["已签收", "脚本已确认", "等待发布", "已发布"].includes(form.elements.status.value)) form.elements.status.value = "已寄样";
    });
    $("#product-picker-search").addEventListener("input", renderProductPickerOptions);
    $("#product-picker-toggle").addEventListener("click", () => {
      const menu = $("#product-picker-menu");
      setProductPickerOpen(menu.hidden);
    });
    $("#sync-wholesale-products").addEventListener("click", async () => {
      await loadWholesaleProducts({ manual: true });
      renderProductPickerOptions();
      setProductPickerOpen(true);
    });
    $("#product-picker-menu").addEventListener("click", (event) => {
      const option = event.target.closest("[data-product-option]");
      if (!option) return;
      toggleProductInForm(option.dataset.productOption);
      setProductPickerOpen(true);
    });
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".product-picker")) setProductPickerOpen(false);
    });
    ["input", "change"].forEach((eventName) => {
      $("#placement-form [name='creator']").addEventListener(eventName, (event) => {
        applyCreatorToPlacementForm(event.target.value);
        renderDuplicateCooperationWarning();
      });
    });
    $("#add-creator").addEventListener("click", () => openCreatorForm());
    $("#bulk-outreach").addEventListener("click", () => {
      const selectedRows = creators.filter((item) => selectedCreatorIds.has(item.id));
      const rows = selectedRows.length ? selectedRows : filteredCreators().filter(canOutreachTarget);
      openCreatorOutreachDialog(rows);
    });
    $("#bulk-wechat").addEventListener("click", () => {
      const selectedRows = creators.filter((item) => selectedCreatorIds.has(item.id));
      const rows = selectedRows.length ? selectedRows : filteredCreators().filter(canWechatQueueCreator);
      openWechatQueueDialog(rows);
    });
    $("#select-all-outreach").addEventListener("change", (event) => {
      filteredCreators().filter(canSelectCreator).forEach((item) => {
        if (event.target.checked) selectedCreatorIds.add(item.id);
        else selectedCreatorIds.delete(item.id);
      });
      renderCreators();
    });
    $("#copy-wechat-list").addEventListener("click", copyWechatQueue);
    ["outreach-added-filter", "outreach-email-filter", "outreach-status-filter"].forEach((id) => {
      $(`#${id}`)?.addEventListener("input", renderOutreachDialog);
    });
    $("#wechat-preview").addEventListener("click", async (event) => {
      const id = event.target.closest("[data-copy-wechat]")?.dataset.copyWechat;
      if (!id) return;
      const creator = creators.find((item) => item.id === id);
      if (creator) await copyText(creatorWechat(creator), "微信号已复制");
    });
    $("#creator-table").addEventListener("click", (event) => {
      const outreachId = event.target.closest("[data-creator-outreach]")?.dataset.creatorOutreach;
      if (outreachId) {
        const creator = creators.find((item) => item.id === outreachId);
        openCreatorOutreachDialog(creator ? [creator] : []);
        return;
      }
      const id = event.target.closest("[data-edit-creator]")?.dataset.editCreator;
      if (!id) return;
      const creator = creators.find((item) => item.id === id);
      openCreatorForm(creator);
    });
    $("#creator-table").addEventListener("change", (event) => {
      const id = event.target.closest("[data-select-creator]")?.dataset.selectCreator;
      if (!id) return;
      if (event.target.checked) selectedCreatorIds.add(id);
      else selectedCreatorIds.delete(id);
      renderCreators();
    });
    $("#classification-workbench").addEventListener("click", async (event) => {
      if (event.target.closest("[data-classification-save]")) {
        await saveClassificationCreator($("#classification-form"));
        return;
      }
      const selectId = event.target.closest("[data-classification-select]")?.dataset.classificationSelect;
      if (selectId) {
        classificationCreatorId = selectId;
        renderClassificationWorkbench();
        return;
      }
      if (event.target.closest("[data-classification-skip]")) {
        const pending = pendingClassificationCreators();
        const currentIndex = pending.findIndex((item) => item.id === classificationCreatorId);
        classificationCreatorId = pending[(currentIndex + 1) % pending.length]?.id || "";
        renderClassificationWorkbench();
        return;
      }
      if (event.target.closest("[data-copy-classification-name]")) {
        const current = creators.find((item) => item.id === classificationCreatorId);
        if (!current) return;
        await navigator.clipboard.writeText(current.name);
        toast("达人名称已复制");
      }
    });
    $("#classification-workbench").addEventListener("input", (event) => {
      if (event.target.name !== "fansText") return;
      const preview = $("#classification-tier-preview");
      if (preview) preview.textContent = creatorTierByFans(fanCountFromText(event.target.value));
    });
    $("#classification-workbench").addEventListener("submit", async (event) => {
      event.preventDefault();
      if (event.target.id === "classification-form") await saveClassificationCreator(event.target);
    });
    $("#creator-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const next = formToCreator(event.currentTarget);
      const index = creators.findIndex((item) => item.id === next.id);
      if (index >= 0) creators[index] = next;
      else creators.push(next);
      if (next.creatorType && !creatorTypeOptions().includes(next.creatorType)) {
        customCreatorTypes.push(next.creatorType);
        saveCustomCreatorTypes();
      }
      saveCreators();
      $("#creator-dialog").close();
      hydrateControls();
      renderCreators();
      toast("达人资料正在提交，等待服务器确认");
      syncServerInBackground();
    });
    $("#blacklist-list").addEventListener("click", async (event) => {
      const id = event.target.closest("[data-clear-blacklist]")?.dataset.clearBlacklist;
      if (!id) return;
      const creator = creators.find((item) => item.id === id);
      if (!creator) return;
      creator.isBlacklisted = false;
      creator.blacklistReason = "";
      saveCreators();
      if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
      renderCreators();
      toast("已移出黑名单");
    });
    $("#add-creator-type").addEventListener("click", async () => {
      const input = $("#new-creator-type");
      const value = input.value.trim();
      if (!value) return;
      if (!creatorTypeOptions().includes(value)) {
        customCreatorTypes.push(value);
        saveCustomCreatorTypes();
        if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
      }
      input.value = "";
      hydrateControls();
      renderCreators();
      toast("达人类型已新增");
    });
    $("#resync-creators").addEventListener("click", async () => {
      syncCreatorsFromPlacements();
      if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
      renderAll();
      toast("已根据当前真实台账同步合作记录");
    });
    $("#download-template").addEventListener("click", () => {
      downloadText(`xhs-media-template-${today()}.csv`, buildCsvTemplate(), "text/csv;charset=utf-8");
    });
    $("#export-data").addEventListener("click", () => {
      downloadText(`xhs-media-${today()}.json`, JSON.stringify({ placements, creators, customCreatorTypes, monthlyBudgets, promotionSkus }, null, 2), "application/json");
    });
    $("#import-data").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        placements = Array.isArray(data) ? data : data.placements;
        if (!Array.isArray(placements)) throw new Error("invalid data");
        if (Array.isArray(data.creators)) creators = data.creators.map(normalizeCreator);
        if (Array.isArray(data.customCreatorTypes)) customCreatorTypes = data.customCreatorTypes;
        if(data.promotionSkus&&typeof data.promotionSkus==='object'&&!Array.isArray(data.promotionSkus))promotionSkus={...promotionSkus,...data.promotionSkus};
        rebuildPromotionCatalog();
        if (data.monthlyBudgets && typeof data.monthlyBudgets === "object" && !Array.isArray(data.monthlyBudgets)) monthlyBudgets = data.monthlyBudgets;
        savePlacements();
        saveCreators();
        saveCustomCreatorTypes();
        saveMonthlyBudgets();
        syncCreatorsFromPlacements();
        if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
        renderAll();
        toast("数据已导入");
      } catch {
        toast("导入失败，请检查文件");
      } finally {
        event.target.value = "";
      }
    });
    $("#import-csv").addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const rows = parseCsv(await file.text());
        const headers = rows.shift()?.map((header) => header.trim()) || [];
        const imported = rows.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index]?.trim() || ""]))).map(rowToPlacement).filter((item) => item.creator && item.product);
        if (!imported.length) throw new Error("empty csv");
        placements = [...imported, ...placements];
        savePlacements();
        syncCreatorsFromPlacements();
        if(!await flushServerSave()){toast("修改尚未获服务器确认，请查看顶部同步状态");return;}
        renderAll();
        toast(`已导入 ${imported.length} 条CSV记录`);
      } catch {
        toast("CSV导入失败，请检查模板");
      } finally {
        event.target.value = "";
      }
    });
    $("#copy-report").addEventListener("click", async () => {
      await copyText(buildReport(), "复盘简报已复制");
    });
    $("#copy-followups").addEventListener("click", async () => {
      await copyText(buildFollowupReport(), "跟进清单已复制");
    });
    $("#copy-brief").addEventListener("click", async () => {
      const item = activeBriefItem();
      if (!item) return;
      await copyText(cooperationBriefText(item), "合作要求已复制");
    });
    $("#download-brief-image").addEventListener("click", () => {
      const item = activeBriefItem();
      if (!item) return;
      downloadCooperationBriefImage(item);
    });
    $("#copy-outreach-email").addEventListener("click", async () => {
      await copyOutreachDrafts();
    });
    $("#open-mailto").addEventListener("click", () => {
      openCreatorMailDrafts();
    });
  }

  function switchView(name) {
    $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.view === name));
    $$(".view").forEach((view) => view.classList.toggle("active", view.id === `${name}-view`));
    renderAll();
  }

  function requestPlacementDeletion(id) {
    if (pendingPlacementDeletion) { toast("删除正在提交，请勿重复点击"); return; }
    const item = placements.find(row => row.id === id);
    if (!item) { toast("这条记录已不存在，请关闭窗口查看最新台账"); return; }
    if (!$("#placement-dialog").open) openForm(item);
    $("#placement-delete-label").textContent = `确认删除「${item.creator || "未命名博主"} · ${item.product || "未填写产品"}」这条投放记录？`;
    $("#placement-delete-confirm").hidden = false;
    $("#placement-delete-confirm").scrollIntoView({block:"nearest"});
  }

  function selectFollowups(ids, checked) {
    if (pendingPlacementDeletion) return;
    const visible = new Set([...followupGroups.values()].flat());
    for (const id of ids) {
      if (checked && visible.has(id)) selectedFollowupIds.add(id);
      else if (!checked) selectedFollowupIds.delete(id);
    }
    updateFollowupSelection();
  }

  function updateFollowupSelection() {
    const visible = [...new Set([...followupGroups.values()].flat())];
    const busy = Boolean(pendingPlacementDeletion);
    const mark = (input, ids) => {
      const count = ids.filter(id => selectedFollowupIds.has(id)).length;
      input.checked = ids.length > 0 && count === ids.length;
      input.indeterminate = count > 0 && count < ids.length;
      input.disabled = busy || !ids.length;
    };
    mark($("#followup-select-all"), visible);
    $$("[data-followup-group]").forEach(input => mark(input, followupGroups.get(input.dataset.followupGroup) || []));
    $$("[data-followup-select]").forEach(input => {
      mark(input, [input.dataset.followupSelect]);
      input.closest(".task-card")?.classList.toggle("is-selected", input.checked);
    });
    $("#followup-selected-count").textContent = `已选 ${selectedFollowupIds.size} 条`;
    $("#followup-clear-selection").disabled = busy || !selectedFollowupIds.size;
    $("#followup-delete-selected").disabled = busy || !selectedFollowupIds.size;
  }

  function requestBulkPlacementDeletion() {
    if (pendingPlacementDeletion) { updatePlacementDeletion(); return; }
    confirmedBulkIds = [...selectedFollowupIds];
    const rows = confirmedBulkIds.map(id => placements.find(row => row.id === id));
    if (!rows.length || rows.some(row => !row)) { renderFollowups(); toast("选择的记录已变化，请重新核对选择"); return; }
    $("#followup-delete-summary").textContent = `已选择 ${rows.length} 条投放记录。`;
    $("#followup-delete-preview").innerHTML = rows.map(row => `<li>${escapeHtml(row.creator || "未命名博主")} · ${escapeHtml(row.product || "未填写产品")}</li>`).join("");
    $("#followup-confirm-delete").textContent = `确认删除 ${rows.length} 条`;
    $("#followup-confirm-delete").disabled = false;
    const dialog = $("#followup-delete-dialog");
    const feedback = $("[data-dialog-status]", dialog); if (feedback) feedback.textContent = "";
    dialog.showModal();
  }

  function updatePlacementDeletion() {
    if (!pendingPlacementDeletion) return;
    const { ids, bulk } = pendingPlacementDeletion;
    if (cloud?.base && ids.every(id => !cloud.base.placements.some(row => row.id === id)) && !cloud.conflict) {
      pendingPlacementDeletion = null;
      if (bulk) $("#followup-delete-dialog").close();
      else if (ids.includes($("#placement-form").elements.id.value)) $("#placement-dialog").close();
      ids.forEach(id => selectedFollowupIds.delete(id));
      $("[data-delete]").disabled = false;
      $("#placement-form [type='submit']").disabled = false;
      $("#followup-confirm-delete").disabled = false;
      $("#followup-bulk-status").textContent = "";
      updateFollowupSelection();renderAll();toast(`${bulk ? `${ids.length} 条` : ""}投放记录已删除，服务器已确认`);return;
    }
    const message = cloud?.conflict ? "删除未完成：存在版本冲突。请先导出待同步修改，再关闭窗口核对；未覆盖同事的新记录。"
      : cloud?.stopped ? "登录已失效，删除尚未确认。请导出待同步修改，再关闭窗口重新登录。"
      : cloud?.online ? "正在删除，等待服务器确认，请勿重复点击…"
      : "删除尚未获服务器确认，联网后会自动重试。请勿刷新，可先导出待同步修改。";
    const feedback = syncMessage ? `${message} ${syncMessage}` : message;
    if (bulk) {
      $("#followup-bulk-status").textContent = feedback;
      $("#followup-delete-summary").textContent = feedback;
      $("#followup-confirm-delete").textContent = cloud?.conflict || cloud?.stopped ? "删除待处理" : `正在删除 ${ids.length} 条…`;
    }
    toast(feedback);
  }

  async function deletePlacement(id) {
    return deletePlacements([id], false);
  }

  async function deletePlacements(requestedIds, bulk = false) {
    if (pendingPlacementDeletion) return;
    if (!cloud?.ready || cloud.conflict || cloud.stopped) { toast("当前无法删除，请先处理同步提示；记录仍保留"); return; }
    const ids = [...new Set(requestedIds)];
    if (!ids.length || ids.some(id => !placements.some(row => row.id === id))) { toast("所选记录已变化，请关闭窗口重新选择；未提交删除"); return; }
    const deleting = new Set(ids);
    pendingPlacementDeletion = {ids, bulk};
    $("#placement-delete-confirm").hidden = true;
    $("[data-delete]").disabled = true;
    $("#placement-form [type='submit']").disabled = true;
    $("#followup-confirm-delete").disabled = true;
    updateFollowupSelection();
    placements = placements.filter(row => !deleting.has(row.id));
    // One captured change set: server conflict checking keeps the batch atomic.
    creators = creators.map(row => {
      const removed = new Set((Array.isArray(row.placementIds) ? row.placementIds : []).filter(id => deleting.has(id))).size;
      return removed ? {...row, placementIds:row.placementIds.filter(id => !deleting.has(id)), cooperationCount:Math.max(0, number(row.cooperationCount) - removed)} : row;
    });
    savePlacements();updatePlacementDeletion();
    try { await flushServerSave(); } catch (error) { syncMessage = error.message; }
    updatePlacementDeletion();
  }

  function allowSyncInteraction(event) {
    if (event.target.closest('.shared-status-panel,[data-app-update],[data-close],[data-dialog-export],[data-dialog-login]') || event.type === 'keydown' && event.key === 'Escape') return true;
    return Boolean(cloud?.ready && !cloud.conflict && !cloud.stopped);
  }

  function hasPendingLocalSync(){return Boolean(cloud?.pending||cloud?.conflict);}
  function downloadRecovery(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  // A separate read-only page can preserve an old tab's outbox before it is updated.
  // Do not start SharedSync here: starting it would replay queued operations.
  function readStoredPending(key) {
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('pupuhome-shared-outbox-v3');
      let absent=false;
      request.onupgradeneeded=()=>{absent=true;request.transaction.abort();};
      request.onerror=()=>absent?resolve(null):reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        if(!db.objectStoreNames.contains('outbox')){db.close();resolve(null);return;}
        const tx=db.transaction('outbox','readonly'),read=tx.objectStore('outbox').get(key);
        tx.oncomplete=()=>{db.close();resolve(read.result||null);};
        tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('无法读取待同步修改'));};
      };
    });
  }
  async function showDraftRecovery(user) {
    const draft=await readStoredPending('xhs-v3:'+user.id);
    const response=await fetch(API_URL,{cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('暂时无法读取云端记录，请保留原页面后重试');
    const cloudState=await response.json();
    const backup={source:API_URL,account:user.username,at:new Date().toISOString(),draft,cloudState};
    const panel=document.createElement('main');panel.className='recovery-page';
    panel.innerHTML='<h1>保全待同步记录</h1><p>此页面只读取本机草稿与云端记录，不提交、不清除。</p><p id="recovery-count"></p><button type="button" id="recovery-download" class="primary-button">下载核对备份</button><p id="recovery-feedback" role="status"></p><a href="/xhs-media/?ui=20261204-published-followup-v2">备份完成后打开新版</a>';
    document.body.replaceChildren(panel);
    $('#recovery-count').textContent=`本机待同步更改 ${draft?.operations?.length||0} 项；云端投放 ${cloudState.placements?.length||0} 条。请保留原来卡住的页面，先下载备份核对。`;
    $('#recovery-download').onclick=()=>{downloadRecovery(backup,'PR保存故障核对_'+today()+'.json');$('#recovery-feedback').textContent='已发起备份下载，请确认文件已保存。原页面和草稿仍保留。';};
  }
  async function startSharedApp(){
    const response=await fetch('/api/xhs-media/session',{cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(response.status===401){location.replace('/xhs-media/login');return;}
    if(!response.ok)throw Error('当前账号无法访问PR系统，请联系管理员');
    const session=await response.json();
    currentUser=session.user;
    if(new URLSearchParams(location.search).get('recover')==='export'){await showDraftRecovery(currentUser);return;}
    $$("[data-admin-cost]").forEach(el=>{el.hidden=currentUser.role!=="admin";});
    const syncPanel=document.createElement('div');syncPanel.className='shared-status-panel';
    syncPanel.innerHTML='<strong id="shared-user"></strong><span id="shared-version"></span><a href="/stock-ops/">经营协作台</a><button id="shared-export-pending">导出待同步修改</button><button id="shared-recover" hidden>核对冲突</button><button id="legacy-export">导出旧设备缓存</button><button id="shared-logout">退出</button>';
    document.body.prepend(syncPanel);$('#shared-user').textContent=session.user.name+' · PR系统 · 简约界面 · PR 周期版';
    $$("dialog").forEach(dialog => {
      const panel = document.createElement("div");panel.className="dialog-sync-feedback";
      panel.innerHTML='<p data-dialog-status role="status" aria-live="polite"></p><button type="button" class="secondary-button small" data-dialog-export>导出待同步修改</button><a data-dialog-login href="/xhs-media/login" target="_blank" rel="noopener">重新登录</a>';
      (dialog.querySelector("form") || dialog).append(panel);
      panel.querySelector("[data-dialog-export]").onclick=()=>downloadRecovery(cloud.exportPending(),'PR待同步更改_'+today()+'.json');
    });
    cloud=new SharedSync({url:API_URL,versionUrl:'/api/xhs-media/version',key:'xhs-v3:'+session.user.id,
      shape:{creators:'rows',placements:'rows',customCreatorTypes:'value',monthlyBudgets:'map',promotionSkus:'map'},
      read:()=>({creators,placements,customCreatorTypes,monthlyBudgets,promotionSkus}),
      write:s=>{creators=s.creators||[];placements=s.placements||[];customCreatorTypes=s.customCreatorTypes||[];monthlyBudgets=s.monthlyBudgets||{};promotionSkus=s.promotionSkus||{};rebuildPromotionCatalog();},
      render:()=>{hydrateControls();renderAll();},busy:()=>hasOpenEditorDialog()||document.activeElement?.matches('input,textarea,select'),
      authExpired:()=>{if(cloud?.pending||cloud?.conflict){toast('登录已失效，请先导出待同步修改，再重新登录');document.body.classList.add('shared-unavailable');}else location.replace('/xhs-media/login')},
      status:s=>{apiOnline=s.online;hasCurrentSessionChanges=s.pending;syncMessage=s.message||'';
        const message=s.conflict?'保存冲突：修改已保留，请核对':s.pending?(s.online?'正在保存共享数据':'离线：修改待同步'):s.ready&&s.online?'已获服务器确认':'正在连接共享数据';
        $('#save-status').textContent=message+(s.message?' · '+s.message:'')+(!s.storageOK&&s.pending?' · 本机草稿存储不可用，请勿关闭页面，可先导出':'');
        $('#shared-version').textContent='最近确认 '+(s.updatedAt?new Date(s.updatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):'尚未读取');
        $('#shared-recover').hidden=!s.conflict;
        document.body.classList.toggle('shared-unavailable',!s.ready||s.conflict);
        if(pendingPlacementDeletion)updatePlacementDeletion();
        else if(s.conflict||cloud?.stopped)$$('dialog[open] [data-dialog-status]').forEach(el=>el.textContent=$('#save-status').textContent+'；可导出修改并关闭窗口处理');
      }
    });
    $('#shared-export-pending').onclick=()=>downloadRecovery(cloud.exportPending(),'PR待同步更改_'+today()+'.json');
    $('#shared-recover').onclick=async()=>{downloadRecovery(cloud.exportPending(),'PR冲突更改_'+today()+'.json');if(confirm('已导出双方差异所需的本机修改。是否暂以云端版本继续，并清除这份待同步草稿？原修改请依据导出文件核对后重新登记。')){pendingPlacementDeletion=null;$("#followup-bulk-status").textContent="";$("#followup-delete-dialog").close();await cloud.discardAfterExport();}};
    $('#legacy-export').onclick=()=>{const copy={};for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key?.startsWith('xhs_media'))copy[key]=localStorage.getItem(key);}downloadRecovery(copy,'PR旧设备缓存_仅供核对_'+today()+'.json');};
    $('#shared-logout').onclick=async()=>{if(hasPendingLocalSync()&&!confirm('仍有未同步修改，建议先导出。确定退出？'))return;cloud.stop();await fetch('/api/content-ops/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});location.replace('/xhs-media/login');};
    document.body.classList.add('shared-unavailable');
    for(const type of ['click','submit','input','change','keydown'])document.addEventListener(type,event=>{
      if(!allowSyncInteraction(event)){event.preventDefault();event.stopImmediatePropagation();if(event.type==='click')toast(syncMessage||'当前无法提交，请先导出修改并关闭窗口处理登录或同步冲突');}
    },true);
    hydrateControls();bindEvents();renderAll();await cloud.start();
    window.OutreachMail?.mount({user:currentUser,getDrafts:outreachDraftsFromDialog,
      beforeSend:()=>cloud.flush(),afterSend:()=>cloud.refresh()});
    const targetPlacement=new URLSearchParams(location.search).get('placement');
    const loadedProducts=loadWholesaleProducts();
    const targetCatalog=new URLSearchParams(location.search).get('catalog');
    if(targetCatalog!==null){await loadedProducts;openPromotionCatalog(targetCatalog);}
    if(targetPlacement){await loadedProducts;const target=placements.find(p=>p.id===targetPlacement);if(target)openForm(target);else toast('此合作记录已不存在，请在台账核对');}
    const refreshCatalog=()=>{if(!document.hidden&&!hasOpenEditorDialog()&&!document.activeElement?.matches('input,textarea,select')&&Date.now()-catalogCheckedAt>=60000)void loadWholesaleProducts();};
    window.setInterval(refreshCatalog,60000);window.addEventListener('focus',refreshCatalog);
    window.addEventListener('online',()=>cloud.refresh());window.addEventListener('focus',()=>cloud.refresh());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)cloud.refresh()});
    let renderedPrDate=prToday();
    window.setInterval(()=>{const date=prToday();if(date!==renderedPrDate&&!hasOpenEditorDialog()&&!document.activeElement?.matches('input,textarea,select')){renderedPrDate=date;renderAll();}},60000);
    InterfaceUpdate.mount({current:'20261204-published-followup-v2',url:'/api/xhs-media/version',host:syncPanel,
      getBlockReason:()=>hasPendingLocalSync()||cloud?.saving?'有尚未确认的保存或同步冲突，请先完成同步；必要时导出待同步修改。':
        hasOpenEditorDialog()?'请先保存或取消正在编辑的表单，再更新界面。':
        !cloud?.ready||cloud?.stopped?'请先恢复登录和数据连接。':
        document.activeElement?.matches('input,textarea,select')?'请先完成当前输入，再更新界面。':''
    });
    window.addEventListener('beforeunload',e=>{if(hasPendingLocalSync()||hasOpenEditorDialog()){e.preventDefault();e.returnValue='';}});
  }
  startSharedApp().catch(e=>{const el=$('#save-status');if(el)el.textContent=e.message+'；请刷新重试';document.body.classList.add('shared-unavailable');});
})();
