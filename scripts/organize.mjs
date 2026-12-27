import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const input = new URL('../data/research.json', import.meta.url);
const output = new URL('../data/destinations.json', import.meta.url);
const countries = JSON.parse(await readFile(input, 'utf8'));
const countryIds = new Set();
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const string = (value, field) => {
  assert(typeof value === 'string' && value.trim(), `Invalid ${field}`);
  return value.trim();
};
const duration = (value, field) => {
  assert(typeof value === 'number' && Number.isFinite(value) && value > 0, `Invalid ${field}`);
  return value;
};
assert(Array.isArray(countries), 'Expected countries array');
const normalized = countries.map(country => {
  const id = string(country.id, 'country.id');
  assert(!countryIds.has(id), `Duplicate country ${id}`);
  countryIds.add(id);
  const cityIds = new Set();
  assert(Array.isArray(country.cities) && country.cities.length, `Missing cities for ${id}`);
  return {
    ...country, id, name: string(country.name, 'country.name'), region: string(country.region, 'country.region'),
    cities: country.cities.map(city => {
      const cityId = string(city.id, 'city.id');
      assert(!cityIds.has(cityId), `Duplicate city ${id}/${cityId}`);
      cityIds.add(cityId);
      return {
        ...city, id: cityId, name: string(city.name, 'city.name'), reason: string(city.reason, 'city.reason'),
        days: duration(city.days, 'city.days'),
        highlights: (city.highlights ?? []).map(value => string(value, 'highlight')),
        nearby: (city.nearby ?? []).map(place => ({ ...place, name: string(place.name, 'nearby.name'), reason: string(place.reason, 'nearby.reason'), days: duration(place.days, 'nearby.days') })),
        sources: (city.sources ?? []).map(source => {
          const url = new URL(source);
          assert(['https:', 'http:'].includes(url.protocol), 'Invalid source URL');
          return url.href;
        })
      };
    })
  };
});
await writeFile(output, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
process.stdout.write(`Wrote ${normalized.length} countries to ${fileURLToPath(output)}\n`);
