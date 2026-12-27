import { readFile, writeFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const input = new URL('../data/research.json', import.meta.url);
const output = new URL('../data/destinations.json', import.meta.url);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const countries = JSON.parse(await readFile(input, 'utf8'));
const dataDirectory = new URL('../data/', import.meta.url);
const additions = (await readdir(dataDirectory)).filter(name => /^add-.*\.json$/.test(name)).sort();
for (const name of additions) {
  const extra = JSON.parse(await readFile(new URL(name, dataDirectory), 'utf8'));
  assert(Array.isArray(extra), 'Expected country array in ' + name);
  countries.push(...extra);
}
const countryIds = new Set();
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
