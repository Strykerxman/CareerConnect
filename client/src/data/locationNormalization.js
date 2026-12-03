
import {
  locations,
  normalizeLocation
} from './locations.js';

const regionNames = {
  QC: 'Quebec',
  ON: 'Ontario',
  BC: 'British Columbia',
  AB: 'Alberta',
  MB: 'Manitoba',
  SK: 'Saskatchewan',
  NS: 'Nova Scotia',
  NB: 'New Brunswick',
  NL: 'Newfoundland and Labrador',
  PE: 'Prince Edward Island',
  YT: 'Yukon',
  NT: 'Northwest Territories',
  NU: 'Nunavut',
  NY: 'New York',
  MA: 'Massachusetts',
  WA: 'Washington',
  CA: 'California',
  WI: 'Wisconsin'
};

function getAliases(location) {
  const {
    city,
    region,
    country,
    countryCode,
    label
  } = location;

  const regionName = regionNames[region] || region;

  const countries = [
    country,
    countryCode,
    ...(countryCode === 'US' ? ['USA'] : []),
    ...(countryCode === 'GB' ? ['UK'] : [])
  ];

  return [
    label,
    `${city} ${region}`,
    `${city} ${regionName}`,

    ...countries.flatMap(name => [
      `${city} ${name}`,
      `${city} ${region} ${name}`,
      `${city} ${regionName} ${name}`
    ])
  ].map(normalizeLocation);
}

const indexedLocations = locations.map(location => ({
  location,
  aliases: getAliases(location)
}));

export function canonicalizeLocation(value) {
  const original = String(value ?? '').trim();

  if (!original) return '';

  const normalized = normalizeLocation(original);

  const matches = indexedLocations.filter(
    item => item.aliases.includes(normalized)
  );

  // Only normalize when the location is unambiguous.
  if (matches.length === 1) {
    return matches[0].location.label;
  }

  // Preserve unknown or ambiguous legacy locations.
  return original;
}
