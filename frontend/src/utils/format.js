export function formatLocalTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function urgencyClass(urgency) {
  if (!urgency) return 'badge-manual';
  switch (urgency.toLowerCase()) {
    case 'critical':
      return 'badge-critical';
    case 'high':
      return 'badge-high';
    case 'medium':
      return 'badge-medium';
    case 'low':
      return 'badge-low';
    default:
      return 'badge-neutral';
  }
}

export function statusClass(status) {
  if (!status) return 'badge-neutral';
  const s = status.toLowerCase();
  if (['active', 'pending', 'notified', 'not_allocated', 'not allocated'].includes(s)) {
    return 'badge-medium';
  }
  if (['verified', 'allocated', 'accepted', 'in_progress', 'in progress', 'ok', 'available', 'completed', 'resolved'].includes(s)) {
    return 'badge-low';
  }
  if (['rejected', 'declined', 'discarded', 'low', 'deactivated'].includes(s)) {
    return 'badge-critical';
  }
  if (['awaiting_approval', 'awaiting approval', 'on_assignment'].includes(s)) {
    return 'badge-high';
  }
  return 'badge-neutral';
}

export const DISASTER_TYPES = [
  'Flood',
  'Cyclone',
  'Earthquake',
  'Landslide',
  'Fire',
  'Building Collapse',
  'Heavy Rain',
  'Other',
];

export const URGENCY_LEVELS = ['Critical', 'High', 'Medium', 'Low'];
