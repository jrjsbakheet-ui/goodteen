import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DEFAULT_RESOURCES = [
  { title: 'خان أكاديمي', url: 'https://www.khanacademy.org', description: 'دروس تفاعلية مجانية في الرياضيات والعلوم والبرمجة', category: 'تعليم', icon: '📚' },
  { title: 'دولينجو', url: 'https://www.duolingo.com', description: 'تعلّم اللغات باللعب وبأسلوب ممتع', category: 'لغات', icon: '🗣️' },
  { title: 'سكراتش', url: 'https://scratch.mit.edu', description: 'برمجة القصص والألعاب بصريًا للمبتدئين', category: 'برمجة', icon: '🐱' },
  { title: 'كودكاديمي', url: 'https://www.codecademy.com', description: 'مسارات عملية لتعلّم البرمجة وبناء المشاريع', category: 'برمجة', icon: '💻' },
  { title: 'تيد-إد', url: 'https://ed.ted.com', description: 'دروس قصيرة ملهمة في كل المجالات', category: 'معرفة', icon: '🎬' },
  { title: 'ناشيونال جيوغرافيك', url: 'https://kids.nationalgeographic.com', description: 'علوم وطبيعة وحيوانات مصورة بشكل مبسّط', category: 'علوم', icon: '🌍' },
  { title: 'ناسا', url: 'https://www.nasa.gov', description: 'استكشاف الفضاء وأخبار المهمات الفضائية', category: 'فضاء', icon: '🚀' },
  { title: 'كانفا', url: 'https://www.canva.com', description: 'تصميم منشورات وعروض وملصقات بسهولة', category: 'تصميم', icon: '🎨' },
  { title: 'كويزلت', url: 'https://quizlet.com', description: 'بطاقات مراجعة ومجتمعات دراسية للمراجعة السريعة', category: 'دراسة', icon: '🃏' },
  { title: 'جوجل للفنون والثقافة', url: 'https://artsandculture.google.com', description: 'استكشف المتاحف والتراث الثقافي بتقنية 360°', category: 'ثقافة', icon: '🏛️' },
];

const DEFAULT_SITES = [
  { title: 'يوتيوب', url: 'https://www.youtube.com', category: 'فيديو', frame: 'blocked' },
  { title: 'ويكيبيديا', url: 'https://ar.wikipedia.org', category: 'معرفة', frame: 'allowed' },
  { title: 'تيك توك', url: 'https://www.tiktok.com', category: 'فيديو', frame: 'blocked' },
  { title: 'فيسبوك', url: 'https://www.facebook.com', category: 'اجتماعي', frame: 'blocked' },
  { title: 'إنستغرام', url: 'https://www.instagram.com', category: 'صور', frame: 'blocked' },
  { title: 'جيت هاب', url: 'https://github.com', category: 'برمجة', frame: 'blocked' },
  { title: 'خان أكاديمي', url: 'https://www.khanacademy.org', category: 'تعليم', frame: 'blocked' },
  { title: 'بينترست', url: 'https://www.pinterest.com', category: 'أفكار', frame: 'blocked' },
];

const DEFAULT_PROVIDERS = [
  { id: 'local', name: 'التخزين المحلي', description: 'تخزين على الخادم (يعمل دائمًا مجانًا)', freeQuota: 'مساحة الخادم', envKeys: [], connected: true },
  { id: 'google_drive', name: 'Google Drive', description: '15 جيجابايت مجانية لكل حساب جوجل', freeQuota: '15 GB', envKeys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'], connected: false },
  { id: 'dropbox', name: 'Dropbox', description: '2 جيجابايت مجانية وتكامل سهل', freeQuota: '2 GB', envKeys: ['DROPBOX_ACCESS_TOKEN'], connected: false },
  { id: 'onedrive', name: 'OneDrive', description: '5 جيجابايت مجانية من مايكروسوفت', freeQuota: '5 GB', envKeys: ['ONEDRIVE_ACCESS_TOKEN'], connected: false },
  { id: 'pcloud', name: 'pCloud', description: 'مساحة سحابية إضافية', freeQuota: '10 GB', envKeys: ['PCLOUD_ACCESS_TOKEN'], connected: false },
  { id: 'supabase', name: 'Supabase Storage', description: 'مساحة سحابية من Supabase (طبقة مجانية)', freeQuota: '1 GB', envKeys: ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'], connected: false },
  { id: 'cloudflare_r2', name: 'Cloudflare R2', description: 'تخزين Cloudflare R2 المتوافق مع S3', freeQuota: '10 GB', envKeys: ['CLOUDFLARE_R2_ENDPOINT', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_BUCKET'], connected: false },
  { id: 'github', name: 'GitHub Storage', description: 'حفظ الملفات في مستودع GitHub خاص أو عام', freeQuota: 'مساحة المستودع', envKeys: ['GITHUB_STORAGE_TOKEN', 'GITHUB_STORAGE_REPO'], connected: false },
  { id: 'telegram', name: 'Telegram Storage', description: 'حفظ الملفات عبر بوت تيليجرام (مجاني)', freeQuota: 'غير محدود عمليًا للبوت', envKeys: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'], connected: false },
];

function emptyDb() {
  return {
    users: [],
    posts: [],
    reels: [],
    moments: [],
    rooms: [],
    lives: [],
    conversations: [],
    resources: DEFAULT_RESOURCES.map((r, i) => ({ id: `res_${i + 1}`, ...r })),
    sites: DEFAULT_SITES.map((s, i) => ({ id: `site_${i + 1}`, ...s })),
    media: [],
    settings: {
      appName: 'GoodTeen',
      tagline: 'عالمك الاجتماعي — تواصل، شارك، وتعلّم بأمان',
      allowRegistration: true,
      maintenance: false,
      storageProvider: 'local',
      adminPasswordHash: null,
    },
  };
}

export class Store {
  constructor(file) {
    this.file = file;
    this.data = null;
    this.load();
  }

  load() {
    try {
      if (this.file && fs.existsSync(this.file)) {
        const raw = fs.readFileSync(this.file, 'utf8');
        this.data = { ...emptyDb(), ...JSON.parse(raw) };
        this.data.settings = { ...emptyDb().settings, ...(this.data.settings || {}) };
        return;
      }
    } catch (err) {
      console.error('[store] failed to read data file, starting fresh:', err.message);
    }
    this.data = emptyDb();
    this.save();
  }

  save() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[store] failed to persist data:', err.message);
    }
  }
}

export function id(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    bio: u.bio || '',
    color: u.color,
    role: u.role,
    linked: {
      google: u.google ? { email: u.google.email, name: u.google.name, linkedAt: u.google.linkedAt } : null,
      youtube: u.youtube ? { channel: u.youtube.channel, url: u.youtube.url || u.youtube.channel, linkedAt: u.youtube.linkedAt } : null,
    },
    google: u.google ? { email: u.google.email, name: u.google.name, linkedAt: u.google.linkedAt } : null,
    youtube: u.youtube ? { channel: u.youtube.channel, url: u.youtube.url || u.youtube.channel, linkedAt: u.youtube.linkedAt } : null,
    createdAt: u.createdAt,
  };
}

export { DEFAULT_RESOURCES, DEFAULT_SITES, DEFAULT_PROVIDERS };
