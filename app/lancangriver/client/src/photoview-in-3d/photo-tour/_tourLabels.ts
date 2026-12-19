export function formatTourDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) {
    throw new RangeError('Journey distance must be a finite nonnegative number.');
  }
  const km = meters / 1000;
  if (km === 0) return '0 km';
  if (km < 0.1) return '<0.1 km';
  return `${km.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

function monthAnniversary(source: Date, months: number): number {
  const date = new Date(source);
  date.setUTCMonth(source.getUTCMonth() + months, 1);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(source.getUTCDate(), end.getUTCDate()));
  return date.getTime();
}

function durationLabel(count: number, unit: 'hour' | 'day' | 'month' | 'year'): string {
  if (count === 1) return `${unit === 'hour' ? 'an' : 'a'} ${unit} later`;
  return `${count} ${unit}s later`;
}

function destinationDateLabel(unit: 'day' | 'month' | 'year', destination: Date, destinationDay: number | null): string {
  const date = destinationDay === null ? destination : new Date(destinationDay * 86_400_000);
  if (destinationDay !== null && (!Number.isInteger(destinationDay) || !Number.isFinite(date.getTime()))) {
    throw new RangeError('Journey elapsed time requires valid capture calendar days.');
  }
  const day = destinationDay === null ? date.getDate() : date.getUTCDate();
  const month = destinationDay === null ? date.getMonth() : date.getUTCMonth();
  const year = destinationDay === null ? date.getFullYear() : date.getUTCFullYear();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (unit === 'year') return `It's year ${year}`;
  if (unit === 'month') return `It's ${months[month]} / ${year}`;
  const suffix = day % 100 >= 11 && day % 100 <= 13
    ? 'th'
    : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th';
  return `It's ${String(day).padStart(2, '0')}${suffix} / ${months[month]}`;
}

export function formatTourElapsed(
  sourceTime: number,
  destinationTime: number,
  sourceDay: number | null,
  destinationDay: number | null,
): string | null {
  const source = new Date(sourceTime);
  const destination = new Date(destinationTime);
  if (!Number.isFinite(source.getTime()) || !Number.isFinite(destination.getTime())) {
    throw new RangeError('Journey elapsed time requires valid capture timestamps.');
  }
  const delta = destinationTime - sourceTime;
  if (delta <= 0) return null;
  if (sourceDay !== null && destinationDay !== null) {
    const sourceCalendar = new Date(sourceDay * 86_400_000);
    const destinationCalendar = new Date(destinationDay * 86_400_000);
    if (!Number.isInteger(sourceDay) || !Number.isInteger(destinationDay) ||
      !Number.isFinite(sourceCalendar.getTime()) || !Number.isFinite(destinationCalendar.getTime())) {
      throw new RangeError('Journey elapsed time requires valid capture calendar days.');
    }
    const years = destinationCalendar.getUTCFullYear() - sourceCalendar.getUTCFullYear();
    if (years === 1) return 'Next year';
    if (years * 12 + destinationCalendar.getUTCMonth() - sourceCalendar.getUTCMonth() === 1) {
      return 'Next month';
    }
    if (destinationDay - sourceDay === 1) return 'Next day';
  }
  if (delta < 3_600_000) return null;

  let months = (destination.getUTCFullYear() - source.getUTCFullYear()) * 12 +
    destination.getUTCMonth() - source.getUTCMonth();
  if (monthAnniversary(source, months) > destinationTime) months--;
  if (months >= 12) {
    const years = Math.floor(months / 12);
    return years >= 4 ? destinationDateLabel('year', destination, destinationDay) : durationLabel(years, 'year');
  }
  if (months > 0) {
    return months >= 4 ? destinationDateLabel('month', destination, destinationDay) : durationLabel(months, 'month');
  }
  const days = Math.floor(delta / 86_400_000);
  if (days > 0) return days >= 4 ? destinationDateLabel('day', destination, destinationDay) : durationLabel(days, 'day');
  return durationLabel(Math.floor(delta / 3_600_000), 'hour');
}
