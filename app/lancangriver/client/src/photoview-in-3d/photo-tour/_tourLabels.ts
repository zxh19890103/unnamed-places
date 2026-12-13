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

function durationLabel(count: number, unit: string, remainder = 0, nextUnit = ''): string {
  const word = (value: number, name: string) => `${value} ${name}${value === 1 ? '' : 's'}`;
  return `${word(count, unit)}${remainder > 0 ? ` ${word(remainder, nextUnit)}` : ''} later`;
}

export function formatTourElapsed(sourceTime: number, destinationTime: number): string | null {
  const source = new Date(sourceTime);
  const destination = new Date(destinationTime);
  if (!Number.isFinite(source.getTime()) || !Number.isFinite(destination.getTime())) {
    throw new RangeError('Journey elapsed time requires valid capture timestamps.');
  }
  const delta = destinationTime - sourceTime;
  if (delta < 60_000) return null;

  let months = (destination.getUTCFullYear() - source.getUTCFullYear()) * 12 +
    destination.getUTCMonth() - source.getUTCMonth();
  let anniversary = monthAnniversary(source, months);
  if (anniversary > destinationTime) anniversary = monthAnniversary(source, --months);
  if (months >= 12) {
    const years = Math.floor(months / 12);
    return durationLabel(years, 'year', months - years * 12, 'month');
  }
  if (months > 0) {
    return durationLabel(months, 'month', Math.floor((destinationTime - anniversary) / 86_400_000), 'day');
  }
  const days = Math.floor(delta / 86_400_000);
  if (days > 0) {
    return durationLabel(days, 'day', Math.floor((delta % 86_400_000) / 3_600_000), 'hour');
  }
  const hours = Math.floor(delta / 3_600_000);
  const minutes = Math.floor((delta % 3_600_000) / 60_000);
  return hours > 0
    ? durationLabel(hours, 'hour', minutes >= 15 ? minutes : 0, 'minute')
    : durationLabel(minutes, 'minute');
}
