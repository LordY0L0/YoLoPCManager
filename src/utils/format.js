export function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const val = bytes / Math.pow(k, i);
  const d = i >= 3 ? Math.max(decimals, 2) : i === 0 ? 0 : decimals;
  return `${val.toFixed(d)} ${sizes[i]}`;
}

export function formatNumber(num) {
  if (num == null) return '0';
  return Number(num).toLocaleString();
}

export function formatDuration(ms) {
  if (!ms || ms < 1000) return '< 1s';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${min}m ${rem}s`;
}

export function formatUptime(sec) {
  if (!sec) return '0m';
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

export function formatDate(ms) {
  if (!ms) return '—';
  const d = new Date(ms);
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function truncateMiddle(str, maxLen = 64) {
  if (!str || str.length <= maxLen) return str || '';
  const half = Math.floor((maxLen - 3) / 2);
  return `${str.slice(0, half)}...${str.slice(-half)}`;
}

export function getHealthStyles(health) {
  if (health === 'critical') {
    return {
      text: 'text-rose-400',
      bg: 'bg-rose-500/15',
      border: 'border-rose-500/30',
      bar: 'bg-gradient-to-r from-rose-500 to-orange-500',
      stroke: '#f43f5e',
      label: 'Low Space',
    };
  }
  if (health === 'warning') {
    return {
      text: 'text-amber-400',
      bg: 'bg-amber-500/15',
      border: 'border-amber-500/30',
      bar: 'bg-gradient-to-r from-amber-500 to-yellow-400',
      stroke: '#f59e0b',
      label: 'Getting Full',
    };
  }
  return {
    text: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    bar: 'bg-gradient-to-r from-cyan-400 to-emerald-400',
    stroke: '#10b981',
    label: 'Healthy',
  };
}
