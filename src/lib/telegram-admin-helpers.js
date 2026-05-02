/**
 * Telegram Admin Helper Utilities
 * 
 * Quick reference functions for admin panel integration
 */

/**
 * Format phone number for display
 */
export function formatPhoneNumber(phone) {
  const str = String(phone || "").trim();
  if (!str) return "Unknown";
  if (str.length <= 6) return str[0] + "***" + str.slice(-1);
  return str.slice(0, 5) + "****" + str.slice(-2);
}

/**
 * Get status badge color
 */
export function getStatusColor(status) {
  const colors = {
    "active": "green",
    "pending": "yellow",
    "inactive": "gray",
    "waiting_otp": "blue",
    "verified": "green",
    "failed": "red",
    "expired": "orange"
  };
  return colors[status] || "gray";
}

/**
 * Get status display text (Indonesian)
 */
export function getStatusLabel(status) {
  const labels = {
    "active": "Aktif",
    "pending": "Menunggu",
    "inactive": "Tidak Aktif",
    "waiting_otp": "Menunggu OTP",
    "verified": "Terverifikasi",
    "failed": "Gagal",
    "expired": "Kedaluwarsa"
  };
  return labels[status] || status;
}

/**
 * Validate phone number format
 */
export function isValidPhoneNumber(phone) {
  const str = String(phone || "").trim();
  return /^\+?[\d\s\-\(\)]{10,}$/.test(str);
}

/**
 * Validate OTP format (4-8 digits)
 */
export function isValidOtp(otp) {
  const str = String(otp || "").trim();
  return /^\d{4,8}$/.test(str);
}

/**
 * Format currency to IDR
 */
export function formatCurrency(value) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

/**
 * Format date to readable format
 */
export function formatDate(dateString) {
  if (!dateString) return "-";
  try {
    return new Date(dateString).toLocaleString('id-ID', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return "-";
  }
}

/**
 * Get remaining time from expiry time
 */
export function getRemainingTime(expiryTime) {
  const now = Date.now();
  const expiry = new Date(expiryTime).getTime();
  const remaining = Math.max(0, expiry - now);
  
  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  
  if (remaining === 0) return "Expired";
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

/**
 * Check if session is expired
 */
export function isSessionExpired(expiryTime) {
  return new Date(expiryTime).getTime() < Date.now();
}

/**
 * Build API request headers for admin
 */
export function getAdminHeaders() {
  return {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
}

/**
 * Parse API error response
 */
export function parseApiError(response) {
  if (response?.message) {
    return response.message;
  }
  if (typeof response === 'string') {
    return response;
  }
  return "Terjadi kesalahan yang tidak terduga";
}

/**
 * Generate summary statistics
 */
export function generateSummary(accounts) {
  return {
    total: accounts?.length || 0,
    active: accounts?.filter(a => a.status === 'active').length || 0,
    pending: accounts?.filter(a => a.status === 'pending').length || 0,
    inactive: accounts?.filter(a => a.status === 'inactive').length || 0,
    withPassword: accounts?.filter(a => a.hasPassword).length || 0,
    totalPrice: accounts?.reduce((sum, a) => sum + (a.price || 0), 0) || 0
  };
}

/**
 * Export accounts to CSV
 */
export function exportAccountsToCSV(accounts) {
  const headers = ['ID', 'Phone Number', 'Country', 'Label', 'Price', 'Status', 'Has Password', 'Created At'];
  const rows = accounts.map(acc => [
    acc.id,
    acc.phoneNumber,
    acc.country,
    acc.label,
    acc.price,
    acc.status,
    acc.hasPassword ? 'Yes' : 'No',
    acc.createdAt
  ]);
  
  const csv = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell || "").replace(/"/g, '""')}"`).join(','))
    .join('\n');
  
  return csv;
}

/**
 * Download CSV file
 */
export function downloadCSV(csv, filename = 'telegram-accounts.csv') {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Copy to clipboard helper
 */
export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    console.error('Failed to copy:', err);
    return false;
  }
}

/**
 * Validate bulk pricing data
 */
export function validateBulkPricing(prices) {
  if (!Array.isArray(prices)) {
    return { valid: false, error: "Data harus berupa array" };
  }
  
  for (let i = 0; i < prices.length; i++) {
    const item = prices[i];
    if (!item.accountId) {
      return { valid: false, error: `Item #${i+1}: Account ID wajib diisi` };
    }
    if (typeof item.price !== 'number' || item.price < 0) {
      return { valid: false, error: `Item #${i+1}: Price harus berupa angka positif` };
    }
  }
  
  return { valid: true };
}

/**
 * Get OTP session status icon
 */
export function getOtpStatusIcon(status) {
  const icons = {
    "waiting_otp": "⏳",
    "verified": "✅",
    "failed": "❌",
    "expired": "⏰"
  };
  return icons[status] || "❓";
}

/**
 * Build Telegram account form validation
 */
export function validateTelegramAccountForm(data) {
  const errors = [];
  
  if (!data.phoneNumber?.trim()) {
    errors.push("Nomor telepon wajib diisi");
  } else if (!isValidPhoneNumber(data.phoneNumber)) {
    errors.push("Format nomor telepon tidak valid");
  }
  
  if (!data.apiId?.trim()) {
    errors.push("API ID wajib diisi");
  }
  
  if (!data.apiHash?.trim()) {
    errors.push("API Hash wajib diisi");
  }
  
  if (data.price === undefined || data.price < 0) {
    errors.push("Harga harus berupa angka positif");
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Build OTP verification form validation
 */
export function validateOtpForm(data) {
  const errors = [];
  
  if (!data.sessionId?.trim()) {
    errors.push("Session ID wajib diisi");
  }
  
  if (!data.otp?.trim()) {
    errors.push("OTP wajib diisi");
  } else if (!isValidOtp(data.otp)) {
    errors.push("OTP harus berupa 4-8 digit angka");
  }
  
  if (!data.phoneNumber?.trim()) {
    errors.push("Nomor telepon wajib diisi");
  } else if (!isValidPhoneNumber(data.phoneNumber)) {
    errors.push("Format nomor telepon tidak valid");
  }
  
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Create notification object
 */
export function createNotification(type, message, details = null) {
  return {
    type, // 'success', 'error', 'warning', 'info'
    message,
    details,
    timestamp: new Date().toISOString(),
    id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  };
}
