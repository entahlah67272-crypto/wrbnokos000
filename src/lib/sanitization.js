const CONTROL_CHARACTER_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const CONTROL_CHARACTER_TEST_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const HTML_TAG_REGEX = /<\s*\/?\s*[a-z][^>]*>/i;
const ENCODED_HTML_REGEX = /(?:%3c|%3e|&lt;|&gt;|&#0*60;|&#0*62;|&#x0*3c;|&#x0*3e;)/i;
const SCRIPT_URL_REGEX = /\b(?:javascript|data|vbscript)\s*:/i;
const EVENT_HANDLER_REGEX = /\bon[a-z]+\s*=/i;

// XSS Prevention - Enhanced Security
const SVG_SCRIPT_REGEX = /<\s*svg[^>]*>[\s\S]*?<\s*\/\s*svg\s*>/gi;
const IFRAME_REGEX = /<\s*iframe[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi;
const FRAME_REGEX = /<\s*frame[^>]*>/gi;
const OBJECT_EMBED_REGEX = /<\s*(object|embed)[^>]*>/gi;
const STYLE_TAG_REGEX = /<\s*style[^>]*>[\s\S]*?<\s*\/\s*style\s*>/gi;
const STYLE_ATTR_REGEX = /\bstyle\s*=\s*"[^"]*"/gi;
const DATA_ATTR_REGEX = /\bdata:text\/html|data:application\/javascript/gi;
const CSS_EXPRESSION_REGEX = /expression\s*\(|behavior\s*:/gi;


export function hasControlCharacters(value) {
  return CONTROL_CHARACTER_TEST_REGEX.test(String(value || ""));
}

export function normalizeTextInput(value, options = {}) {
  const { maxLength = 1000, collapseWhitespace = false } = options;
  let text = typeof value === "string" ? value : "";

  try {
    text = text.normalize("NFKC");
  } catch {
  }

  text = text.replace(CONTROL_CHARACTER_REGEX, "").trim();

  if (collapseWhitespace) {
    text = text.replace(/\s+/g, " ");
  }

  if (Number.isFinite(maxLength) && maxLength > 0) {
    text = text.slice(0, maxLength);
  }

  return text;
}

export function containsUnsafeHtml(value) {
  const normalized = normalizeTextInput(value, { maxLength: 2000 });
  return (
    HTML_TAG_REGEX.test(normalized) ||
    ENCODED_HTML_REGEX.test(normalized) ||
    SCRIPT_URL_REGEX.test(normalized) ||
    EVENT_HANDLER_REGEX.test(normalized) ||
    normalized.includes("<") ||
    normalized.includes(">")
  );
}

export function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (m) => {
    switch (m) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      case "'": return "&#039;";
      default: return m;
    }
  });
}

export function normalizeDisplayNameInput(name) {
  return normalizeTextInput(name, { maxLength: 100, collapseWhitespace: true });
}

export function normalizeEmailInput(email) {
  return normalizeTextInput(email, { maxLength: 255 }).toLowerCase();
}

export function sanitizeHtml(str) {
  if (typeof str !== "string") return "";
  const withoutTags = normalizeTextInput(str).replace(/<[^>]*>?/gm, "");
  return escapeHtml(withoutTags);
}

export function isValidDisplayName(name) {
  const normalized = normalizeDisplayNameInput(name);
  if (!normalized || normalized.length < 3 || normalized.length > 100) return false;
  if (containsUnsafeHtml(normalized)) return false;
  return !/[<>"'`&=]/.test(normalized);
}

export function isValidEmail(email) {
  const normalized = normalizeEmailInput(email);
  if (!normalized || normalized.length > 255) return false;
  if (containsUnsafeHtml(normalized)) return false;
  const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return regex.test(normalized);
}

export function isStrongPassword(password) {
  if (typeof password !== "string") return false;
  if (password !== password.trim()) return false;
  if (hasControlCharacters(password)) return false;
  if (password.length < 8 || password.length > 72) return false;
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password);
}

const PROFANITY_LIST = [
  'anjing', 'babi', 'kontol', 'memek', 'tai', 'tahi', 'bangsat', 'goblok', 'tolol', 'sialan',
  'brengsek', 'sial', 'setan', 'iblis', 'kafir', 'haram', 'sundal', 'pelacur', 'jalang',
  'bajingan', 'keparat', 'bedebah', 'cabul', 'asusila', 'zina', 'kntl', 'mmk',
  'jancok', 'bego', 'gila', 'edan', 'sengek', 'mangga', 'cebong', 'tipu', 'bohong',
  'perepot', 'ponyok', 'pukul', 'kepala', 'biji', 'pentil', 'susu', 'pantat', 'dubur',
  'jembut', 'kimak', 'bencong', 'celeng', 'butut', 'buntut', 'erot', 'kacang', 'kunyuk',
  'monyet', 'pesek', 'tukang', 'sengketa', 'hina', 'hinaan', 'leceh', 'remeh', 'hamba',
  'bodoh', 'dungu', 'moron', 'culas', 'jahat', 'licik', 'munafik', 'penipu', 'pencuri',
  'shit', 'fuck', 'damn', 'ass', 'asshole', 'bastard', 'bitch', 'crap', 'cunt',
  'dick', 'dipshit', 'douche', 'dumbass', 'fag', 'goddamn', 'hell', 'ho', 'jackass',
  'jerk', 'motherfucker', 'prick', 'pussy', 'slut', 'sonofabitch', 'turd', 'twat',
  'whore', 'wuss', 'arse', 'bloody', 'bugger', 'cock', 'cocksucking', 'arse',
  'damn', 'dammit', 'damned', 'dammit', 'dang', 'darn', 'darned', 'fart',
  'freaking', 'frigging', 'gawd', 'gosh', 'heck', 'hell', 'jeez', 'crud',
  'piss', 'pissed', 'shitty', 'shithole', 'bullshit', 'horseshit', 'apeshit',
  'batshit', 'clusterfuck', 'fuckwad', 'fuckhead', 'fuckup', 'mindfuck',
  'блядь', 'блять', 'пиздец', 'пиздеть', 'пизда', 'пизду', 'мудак', 'мудила', 'муда',
  'хуй', 'хуя', 'хуле', 'хулиган', 'ебать', 'ебаный', 'ебёнка', 'еблан', 'еблищ',
  'сука', 'суко', 'суки', 'сучка', 'сучий', 'сучий', 'засранец', 'засранка',
  'говно', 'говняк', 'говняшка', 'говняный', 'говнюк', 'гавно',
  'дерьмо', 'дерьмовый', 'дерьмище', 'дерьмень', 'дерьмяка',
  'мать', 'мать ёб', 'матерь', 'матюг', 'матюга',
  'долбоёб', 'долбаёб', 'долбоящер', 'долбоп',
  'чмо', 'чмошник', 'чморь', 'чморка', 'чмошка',
  'козёл', 'козлина', 'козлище', 'козлопас',
  'подонок', 'подонки', 'подонков', 'подонский',
  'урод', 'уродище', 'уродливый', 'уродская',
  'паразит', 'паразиты', 'паразитский',
  'ублюдок', 'ублюдки', 'ублюдство',
  'كس', 'كسك', 'كسه', 'كسي', 'كسها', 'كسهم', 'كسهن',
  'خرا', 'خراء', 'خرائي', 'خرائك', 'خرائه',
  'تيس', 'تيسة', 'تيسات', 'تيسي',
  'احا', 'احات', 'احاتك', 'احاتها',
  'شرموطة', 'شرموط', 'شرموطات', 'شرموطي',
  'حقير', 'حقيرة', 'حقيرات', 'حقيري',
  'وسخ', 'وسخة', 'وسخات', 'وسخي',
  'قذر', 'قذرة', 'قذرات', 'قذري',
  'ملعون', 'ملعونة', 'ملعونات', 'ملعون',
  'كافر', 'كافرة', 'كافرات', 'كافري',
  'فاسق', 'فاسقة', 'فاسقات', 'فاسقي',
  'خاين', 'خائنة', 'خائنات', 'خائني',
  'عاهرة', 'عاهرات', 'عاهري',
  'زنى', 'زاني', 'زانية', 'زواني',
  'لوط', 'لوطي', 'لوطيات',
  'شيطان', 'شياطين', 'شيطاني',
  'جهنم', 'نار', 'جحيم',
  'ديوث', 'ديوثة', 'ديوثات',
  'stfu', 'wtf', 'ffs', 'smh', 'pos', 'sos', 'bj', 'blj', 'fcuk', 'fck', 'f*ck',
  'sh1t', 'sh!t', 'shtf', 'fubar', 'snafu', 'tfo', 'gtfo', 'stfd'
];

export function censorProfanity(text) {
  if (typeof text !== "string") return "";
  
  let censored = text;
  
  PROFANITY_LIST.forEach(word => {
    const variations = [
      word,
      word.replace(/a/g, '@').replace(/e/g, '3').replace(/o/g, '0').replace(/i/g, '1').replace(/s/g, '5'),
      word.replace(/a/g, 'á').replace(/e/g, 'é').replace(/o/g, 'ó').replace(/i/g, 'í'),
    ];
    
    variations.forEach(variant => {

      const pattern = new RegExp(`\\b${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      
      censored = censored.replace(pattern, (match) => {
        return '*'.repeat(Math.max(match.length, 3));
      });
    });
  });
  
  return censored;
}

export function hasProfanity(text) {
  if (typeof text !== "string") return false;
  return PROFANITY_LIST.some(word => {
    const pattern = new RegExp(`\\b${word}\\b`, 'i');
    return pattern.test(text);
  });
}

// ==================== ENHANCED XSS PREVENTION ====================

/**
 * Sanitize URL to prevent XSS attacks via href/src attributes
 * Blocks javascript:, data:, vbscript:, and other dangerous protocols
 */
export function sanitizeUrl(url) {
  if (typeof url !== "string") return "";
  
  const trimmed = url.trim().toLowerCase();
  
  // Block dangerous protocols
  if (SCRIPT_URL_REGEX.test(trimmed)) return "";
  if (DATA_ATTR_REGEX.test(trimmed)) return "";
  if (trimmed.startsWith("about:")) return "";
  
  // Allow only safe protocols
  const safeProtocols = ['http://', 'https://', 'ftp://', 'mailto:', 'tel:', '/'];
  const hasSafeProtocol = safeProtocols.some(proto => trimmed.startsWith(proto));
  
  // If no protocol, treat as relative URL
  if (!trimmed.includes('://') && !trimmed.startsWith('mailto:') && !trimmed.startsWith('tel:') && !trimmed.startsWith('/')) {
    return trimmed;
  }
  
  return hasSafeProtocol ? url : "";
}

/**
 * Remove all dangerous HTML elements: scripts, iframes, objects, etc.
 */
export function removeDangerousHtmlElements(html) {
  if (typeof html !== "string") return "";
  
  let cleaned = html;
  
  // Remove script tags and content
  cleaned = cleaned.replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "");
  
  // Remove iframe
  cleaned = cleaned.replace(IFRAME_REGEX, "");
  
  // Remove frame
  cleaned = cleaned.replace(FRAME_REGEX, "");
  
  // Remove object and embed
  cleaned = cleaned.replace(OBJECT_EMBED_REGEX, "");
  
  // Remove style tags
  cleaned = cleaned.replace(STYLE_TAG_REGEX, "");
  
  // Remove SVG with scripts
  cleaned = cleaned.replace(SVG_SCRIPT_REGEX, "");
  
  return cleaned;
}

/**
 * Remove dangerous attributes from HTML
 */
export function removeEventHandlers(html) {
  if (typeof html !== "string") return "";
  
  let cleaned = html;
  
  // Remove event handlers
  cleaned = cleaned.replace(/\bon\w+\s*=\s*["'][^"']*["']/gi, "");
  cleaned = cleaned.replace(/\bon\w+\s*=\s*[^\s>]*/gi, "");
  
  // Remove style attributes (can contain CSS expressions)
  cleaned = cleaned.replace(STYLE_ATTR_REGEX, "");
  
  // Remove href with javascript
  cleaned = cleaned.replace(/href\s*=\s*["']?javascript:[^"'>\s]*["']?/gi, "");
  
  // Remove src with javascript or data
  cleaned = cleaned.replace(/src\s*=\s*["']?(?:javascript:|data:)[^"'>\s]*["']?/gi, "");
  
  // Remove data-* attributes that might contain scripts
  cleaned = cleaned.replace(/data-[a-z]+\s*=\s*["'][^"']*["']/gi, "");
  
  return cleaned;
}

/**
 * Prevent CSS injection attacks
 */
export function sanitizeCss(css) {
  if (typeof css !== "string") return "";
  
  let sanitized = css;
  
  // Remove CSS expressions (IE specific)
  sanitized = sanitized.replace(CSS_EXPRESSION_REGEX, "");
  
  // Remove import statements
  sanitized = sanitized.replace(/@import[^;]*;?/gi, "");
  
  // Remove @media queries that might be used to hide content
  sanitized = sanitized.replace(/@media[^{]*{[^}]*}/gi, "");
  
  // Remove behavior (IE specific)
  sanitized = sanitized.replace(/behavior\s*:/gi, "");
  
  return sanitized;
}

/**
 * Check if value contains potential XSS attack vectors
 */
export function detectXssVectors(value) {
  if (typeof value !== "string") return false;
  
  const lowerValue = value.toLowerCase();
  
  const vectors = [
    /<script/i,
    /on\w+\s*=/i,
    /javascript:/i,
    /data:text\/html/i,
    /<iframe/i,
    /<object/i,
    /<embed/i,
    /expression\s*\(/i,
    /vbscript:/i,
    /<svg/i,
    /&#\d+;|&#x[0-9a-f]+;/i, // Numeric character references
  ];
  
  return vectors.some(vector => vector.test(value));
}

/**
 * Comprehensive HTML sanitization with whitelist
 */
export function sanitizeHtmlStrict(html) {
  if (typeof html !== "string") return "";
  
  // First pass: remove dangerous elements
  let sanitized = removeDangerousHtmlElements(html);
  
  // Second pass: remove event handlers and dangerous attributes
  sanitized = removeEventHandlers(sanitized);
  
  // Third pass: escape remaining HTML
  sanitized = escapeHtml(sanitized);
  
  return sanitized;
}

/**
 * Validate and sanitize form attributes
 */
export function validateFormAttribute(name, value) {
  if (typeof name !== "string" || typeof value !== "string") {
    return { valid: false, sanitized: "" };
  }
  
  const lowerName = name.toLowerCase();
  
  // Block dangerous attribute names
  if (lowerName.startsWith("on")) {
    return { valid: false, sanitized: "" };
  }
  
  if (detectXssVectors(value)) {
    return { valid: false, sanitized: "" };
  }
  
  // Sanitize value based on attribute type
  let sanitized = value;
  
  if (lowerName === "href" || lowerName === "src" || lowerName === "action") {
    sanitized = sanitizeUrl(value);
  } else if (lowerName === "style") {
    sanitized = sanitizeCss(value);
  } else if (lowerName === "class" || lowerName === "id") {
    sanitized = normalizeTextInput(value, { maxLength: 255 });
  } else {
    sanitized = escapeHtml(value);
  }
  
  return { valid: !!sanitized, sanitized };
}

/**
 * Decode HTML entities safely
 */
export function decodeHtmlEntities(text) {
  if (typeof text !== "string") return "";
  
  // Create a temporary element to decode entities
  const textarea = typeof document !== "undefined" ? document.createElement("textarea") : null;
  if (!textarea) return text; // Server-side fallback
  
  textarea.innerHTML = text;
  const decoded = textarea.textContent || textarea.innerText || "";
  
  // Check if decoded text contains XSS vectors
  if (detectXssVectors(decoded)) {
    return escapeHtml(decoded);
  }
  
  return decoded;
}

/**
 * Ultra-strict content sanitization for user-generated content
 */
export function sanitizeUserContent(content) {
  if (typeof content !== "string") return "";
  
  // Normalize input
  let sanitized = normalizeTextInput(content, { maxLength: 5000, collapseWhitespace: true });
  
  // Remove all HTML tags
  sanitized = sanitized.replace(/<[^>]*>?/gm, "");
  
  // Escape special characters
  sanitized = escapeHtml(sanitized);
  
  // Censor profanity
  sanitized = censorProfanity(sanitized);
  
  return sanitized;
}
