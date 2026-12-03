
const cities = [
  // Quebec
  ['Montréal', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Québec', 'QC', 'Canada', 'CA', 'Quebec City'],
  ['Laval', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Longueuil', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Brossard', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Dorval', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Gatineau', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Sherbrooke', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Trois-Rivières', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Terrebonne', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Mirabel', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Saint-Jérôme', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Saint-Jean-sur-Richelieu', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Drummondville', 'QC', 'Canada', 'CA', 'Quebec'],
  ['Saguenay', 'QC', 'Canada', 'CA', 'Quebec'],

  // Ontario
  ['Toronto', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Ottawa', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Mississauga', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Brampton', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Waterloo', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Kitchener', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Hamilton', 'ON', 'Canada', 'CA', 'Ontario'],
  ['London', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Kingston', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Markham', 'ON', 'Canada', 'CA', 'Ontario'],
  ['Windsor', 'ON', 'Canada', 'CA', 'Ontario'],

  // Other Canadian cities
  ['Vancouver', 'BC', 'Canada', 'CA', 'British Columbia'],
  ['Victoria', 'BC', 'Canada', 'CA', 'British Columbia'],
  ['Burnaby', 'BC', 'Canada', 'CA', 'British Columbia'],
  ['Surrey', 'BC', 'Canada', 'CA', 'British Columbia'],
  ['Calgary', 'AB', 'Canada', 'CA', 'Alberta'],
  ['Edmonton', 'AB', 'Canada', 'CA', 'Alberta'],
  ['Winnipeg', 'MB', 'Canada', 'CA', 'Manitoba'],
  ['Regina', 'SK', 'Canada', 'CA', 'Saskatchewan'],
  ['Saskatoon', 'SK', 'Canada', 'CA', 'Saskatchewan'],
  ['Halifax', 'NS', 'Canada', 'CA', 'Nova Scotia'],
  ['Moncton', 'NB', 'Canada', 'CA', 'New Brunswick'],
  ['Fredericton', 'NB', 'Canada', 'CA', 'New Brunswick'],
  ["St. John's", 'NL', 'Canada', 'CA', 'Newfoundland and Labrador'],
  ['Charlottetown', 'PE', 'Canada', 'CA', 'Prince Edward Island'],
  ['Whitehorse', 'YT', 'Canada', 'CA', 'Yukon'],
  ['Yellowknife', 'NT', 'Canada', 'CA', 'Northwest Territories'],
  ['Iqaluit', 'NU', 'Canada', 'CA', 'Nunavut'],

  // International examples
  ['New York', 'NY', 'United States', 'US', 'New York USA'],
  ['Boston', 'MA', 'United States', 'US', 'Massachusetts USA'],
  ['Seattle', 'WA', 'United States', 'US', 'Washington USA'],
  ['San Francisco', 'CA', 'United States', 'US', 'California USA'],
  ['Los Angeles', 'CA', 'United States', 'US', 'California USA'],
  ['Montreal', 'WI', 'United States', 'US', 'Wisconsin USA'],
  ['London', 'England', 'United Kingdom', 'GB', 'UK'],
  ['Paris', 'Île-de-France', 'France', 'FR', ''],
  ['Berlin', 'Berlin', 'Germany', 'DE', ''],
  ['Tokyo', 'Tokyo', 'Japan', 'JP', ''],
];

export function normalizeLocation(value) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const locations = cities.map(
  ([city, region, country, countryCode, aliases]) => ({
    city,
    region,
    country,
    countryCode,
    label: `${city}, ${region}, ${country}`,
    searchText: normalizeLocation(
      `${city} ${region} ${country} ${countryCode} ${aliases}`
    )
  })
);

export function searchLocations(query, limit = 8) {
  const normalized = normalizeLocation(query);

  if (normalized.length < 2) return [];

  const words = normalized.split(' ');

  return locations
    .filter(location =>
      words.every(word =>
        location.searchText
          .split(' ')
          .some(part => part.startsWith(word))
      )
    )
    .slice(0, limit);
}

export function isKnownLocation(value) {
  return locations.some(location => location.label === value);
}
