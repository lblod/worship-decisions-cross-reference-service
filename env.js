import envvar from 'env-var';
// import * as N3 from 'n3';
// const { namedNode } = N3.DataFactory;

export const BYPASS_HOP_CENTRAAL_BESTUUR = envvar
  .get('BYPASS_HOP_CENTRAAL_BESTUUR')
  .default('false')
  .asBool();

export const WORSHIP_DECISIONS_BASE_URL = envvar
  .get('WORSHIP_DECISIONS_BASE_URL')
  .default(
    'https://databankerediensten.lokaalbestuur.vlaanderen.be/search/submissions/',
  )
  .asString();

export const SCOPE_SUBMISSIONS_TO_ONE_GRAPH = envvar
  .get('SCOPE_SUBMISSIONS_TO_ONE_GRAPH')
  .default('false')
  .asBool();

export const USE_SUDO_QUERIES = envvar
  .get('USE_SUDO_QUERIES')
  .default('true')
  .asBool();

export const CREATOR =
  'http://lblod.data.gift/services/worship-decisions-cross-reference-service';

// export const RUN_MODE = envvar.get('NODE_ENV').default('production').asString();
//
// export const WRITE_ERRORS = envvar
//   .get('WRITE_ERRORS')
//   .default('false')
//   .asBool();
//
// export const ERROR_GRAPH = envvar
//   .get('ERROR_GRAPH')
//   .default('http://lblod.data.gift/errors')
//   .asUrlString();
//
// export const ERROR_BASE = envvar
//   .get('ERROR_BASE')
//   .default('http://data.lblod.info/errors/')
//   .asUrlString();

const PREFIXES = {
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  mu: 'http://mu.semte.ch/vocabularies/core/',
  pav: 'http://purl.org/pav/',
  dct: 'http://purl.org/dc/terms/',
  org: 'http://www.w3.org/ns/org#',
  regorg: 'http://www.w3.org/ns/regorg#',
  concepts: 'http://lblod.data.gift/concepts/',
  ere: 'http://data.lblod.info/vocabularies/erediensten/',
  besluit: 'http://data.vlaanderen.be/ns/besluit#',
  ext: 'http://mu.semte.ch/vocabularies/ext/',
  organisatie: 'http://lblod.data.gift/vocabularies/organisatie/',
  lblodBesluit: 'http://lblod.data.gift/vocabularies/besluit/',
  ref: 'http://lblod.data.gift/vocabularies/referencing/',
  prov: 'http://www.w3.org/ns/prov#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  meb: 'http://rdf.myexperiment.org/ontologies/base/',
  nmo: 'http://www.semanticdesktop.org/ontologies/2007/03/22/nmo#',
  formdata: 'http://lblod.data.gift/vocabularies/besluit/submission/form-data/',
  BestuurseenheidClassificatieCode:
    'http://data.vlaanderen.be/id/concept/BestuurseenheidClassificatieCode/',
};

// const BASE = {
//   error: ERROR_BASE,
// };

// export const NAMESPACES = (() => {
//   const all = {};
//   for (const key in PREFIXES)
//     all[key] = (pred) => namedNode(`${PREFIXES[key]}${pred}`);
//   return all;
// })();

// export const BASES = (() => {
//   const all = {};
//   for (const key in BASE) all[key] = (pred) => namedNode(`${BASE[key]}${pred}`);
//   return all;
// })();

export const SPARQL_PREFIXES = (() => {
  const all = [];
  for (const key in PREFIXES) all.push(`PREFIX ${key}: <${PREFIXES[key]}>`);
  return all.join('\n');
})();
