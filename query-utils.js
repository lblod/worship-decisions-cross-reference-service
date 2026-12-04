import * as mu from 'mu';
import * as env from './env';
import * as rst from 'rdf-string-ttl';
import * as sjp from 'sparqljson-parse';
const sparqlJsonParser = new sjp.SparqlJsonParser();

export async function bestuurseenheidForSession(session) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?bestuurseenheid ?uuid
    WHERE {
      ${rst.termToString(session)}
        ext:sessionGroup ?bestuurseenheid .
      ?bestuurseenheid
        rdf:type besluit:Bestuurseenheid ;
        mu:uuid ?uuid .
    }
    LIMIT 1`;

  let response = await mu.query(queryStr, { sudo: true });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);

  if (parsedResults.length === 1) {
    return parsedResults[0].bestuurseenheid;
  } else {
    throw `Unexpected result fetching bestuurseenheid from session ${rst.termToString(session)}`;
  }
}

export async function getOrganisationType(organisation) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?code
    WHERE {
      ${rst.termToString(organisation)} besluit:classificatie ?code .
      ?code rdf:type organisatie:BestuurseenheidClassificatieCode .
    }
    LIMIT 1`,
    { sudo: env.USE_SUDO_QUERIES },
  );

  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  return parsedResults[0]?.code;
}

export async function getRelatedToActiveCKB(eenheid) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?ckb
    WHERE {
      ?ckb
        org:hasSubOrganization ${rst.termToString(eenheid)} ;
        rdf:type ere:CentraalBestuurVanDeEredienst ;
        regorg:orgStatus concepts:63cc561de9188d64ba5840a42ae8f0d6 .
    }
    LIMIT 1`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  return parsedResults[0]?.ckb;
}

export async function getEenheidForDecision(decision) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?eenheid
    WHERE {
      ?submission
        dct:subject ${rst.termToString(decision)} ;
        pav:createdBy ?eenheid .
    }
    LIMIT 1`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  return parsedResults[0]?.eenheid;
}

export async function getReferredDecisionType(
  referrerDecisionType,
  referrerOrgType,
  referredOrgType,
) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?referredDecisionType
    WHERE {
      ?rule
        rdf:type ref:ReferencingRule ;
        rdfs:domain ${rst.termToString(referrerDecisionType)} ;
        rdfs:range ?referredDecisionType ;
        lblodBesluit:decidableBy ${rst.termToString(referrerOrgType)} ;
        lblodBesluit:referredDecidableBy ${rst.termToString(referredOrgType)} .
    }
    LIMIT 1`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  return parsedResults[0]?.referredDecisionType;
}

export async function isCkbRelevantForDecisionType(decisionType) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    ASK {
      ?rule
        rdf:type ref:ReferencingRule ;
        rdfs:domain ${rst.termToString(decisionType)} ;
        lblodBesluit:referredDecidableBy BestuurseenheidClassificatieCode:f9cac08a-13c1-49da-9bcb-f650b0604054 .
    }`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function isDecisionTypeFromCKB(decisionType) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    ASK {
      ?rule
        rdf:type ref:ReferencingRule ;
        rdfs:domain ${rst.termToString(decisionType)} ;
        lblodBesluit:decidableBy BestuurseenheidClassificatieCode:f9cac08a-13c1-49da-9bcb-f650b0604054 .
    }`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  return sparqlJsonParser.parseJsonBoolean(response);
}

export function prepareQueryWithCKB(
  referrerOrganisation, // Gemeente
  referredOrganisation, // EB
  ckb,
  ckbDecisionType,
  referredDecision, // EB Decision
) {
  const query = `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?childDecision
        rdf:type ?what ;
        skos:prefLabel ?displayLabel ;
        pav:createdBy ?eredienst ;
        nmo:sentDate ?dateSent ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?eredienst skos:prefLabel ?niceIngezondenDoor .
    }
    WHERE {
      ${referrerOrganisation ? `VALUES ?eenheid { ${rst.termToString(referrerOrganisation)} }` : ''}
      ${referredOrganisation ? `VALUES ?eredienst { ${rst.termToString(referredOrganisation)} }` : ''}
      ${ckbDecisionType ? `VALUES ?besluitType { ${rst.termToString(ckbDecisionType)} }` : ''}
      ${referredDecision ? `VALUES ?childDecision { ${rst.termToString(referredDecision)} }` : ''}
      ${ckb ? `VALUES ?ckb { ${rst.termToString(ckb)} }` : ''}

      FILTER EXISTS {
        ?betrokkenBestuur org:organization ?eredienst .
        ?eenheid ere:betrokkenBestuur ?betrokkenBestuur .
        ?ckb org:hasSubOrganization ?eredienst.
      }

      ?eredienst skos:prefLabel ?eredienstLabel.
      ?ckb skos:prefLabel ?ckbLabel.
      ?besluitType skos:prefLabel ?besluitTypeLabel.
      ?childDecisionType skos:prefLabel ?childDecisionTypeLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}
        ?submission
          a meb:Submission ;
          pav:createdBy ?ckb ;
          nmo:sentDate ?dateSent ;
          mu:uuid ?submissionUuid ;
          prov:generated ?formData .
        ?formData
          dct:type ?besluitType ;
          dct:relation ?childDecision .
        ?childSubmission
          dct:subject ?childDecision ;
          pav:createdBy ?eredienst ;
          prov:generated ?childFormData .
        ?childFormData ext:decisionType ?childDecisionType .
        ?childDecision a ?what .
      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? '}' : ''}

      BIND(CONCAT(?ckbLabel, " namens ", ?eredienstLabel) as ?niceIngezondenDoor)
      BIND(IRI(CONCAT("${env.WORSHIP_DECISIONS_BASE_URL}", STR(?submissionUuid))) as ?seeAlsoUrl)
      BIND(STRBEFORE(STR(?dateSent), "T") AS ?niceDateSent)
      BIND(CONCAT(?childDecisionTypeLabel, " van ", ?eredienstLabel, " gebundeld en verstuurd door ", ?ckbLabel, " op ", ?niceDateSent) as ?displayLabel)
    }`;
  return query;
}

export function prepareQueryWithoutCKB(
  referrerOrganisation,
  referredOrganisation,
  referredDecisionType,
  referredDecision,
) {
  const query = `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?subject a ?what ;
        skos:prefLabel ?displayLabel ;
        nmo:sentDate ?dateSent ;
        formdata:sessionStartedAtTime ?sessionStarted ;
        pav:createdBy ?eredienst ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?eredienst skos:prefLabel ?eredienstLabel .
    }
    WHERE {
      ${referrerOrganisation ? `VALUES ?eenheid { ${rst.termToString(referrerOrganisation)} }` : ''}
      ${referredOrganisation ? `VALUES ?eredienst { ${rst.termToString(referredOrganisation)} }` : ''}
      ${referredDecisionType ? `VALUES ?besluitType { ${rst.termToString(referredDecisionType)} }` : ''}
      ${referredDecision ? `VALUES ?subject { ${rst.termToString(referredDecision)} }` : ''}

      ?betrokkenBestuur org:organization ?eredienst .
      ?eenheid ere:betrokkenBestuur ?betrokkenBestuur .
      ?eredienst skos:prefLabel ?eredienstLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}

        ?submission
          a meb:Submission ;
          mu:uuid ?submissionUuid ;
          nmo:sentDate ?dateSent ;
          dct:subject ?subject ;
          pav:createdBy ?eredienst ;
          prov:generated ?formData .

        ?subject a ?what.

        ?formData
          formdata:sessionStartedAtTime | ext:sessionStartedAtTime ?sessionStarted ;
          dct:type ?besluitType .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? '}' : ''}

      ?besluitType skos:prefLabel ?besluitTypeLabel .

      BIND(IRI(CONCAT("${env.WORSHIP_DECISIONS_BASE_URL}", STR(?submissionUuid))) as ?seeAlsoUrl)
      BIND(STRBEFORE(STR(?dateSent), "T") AS ?niceDateSent)
      BIND(STRBEFORE(STR(?sessionStarted), "T") AS ?niceSessionStarted)
      BIND(CONCAT(?besluitTypeLabel, " verstuurd op ", ?niceDateSent, " voor zittingsdatum ", ?niceSessionStarted) as ?displayLabel)
    }`;
  return query;
}

export function prepareCKBSearchQuery(
  referrerOrganisation,
  referredOrganisation,
  referredDecisionType,
  referredDecision,
) {
  return `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?subject a ?what;
        skos:prefLabel ?displayLabel ;
        nmo:sentDate ?dateSent ;
        formdata:sessionStartedAtTime ?sessionStarted ;
        pav:createdBy ?referredOrganisation ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?referredOrganisation skos:prefLabel ?eredienstLabel .
    } WHERE {
      VALUES ?referredOrganisation { ${rst.termToString(referredOrganisation)} }
      VALUES ?referrerOrganisation { ${rst.termToString(referrerOrganisation)} }
      ${referredDecisionType ? `VALUES ?besluitType { ${rst.termToString(referredDecisionType)} }` : ''}
      ${referredDecision ? `VALUES ?subject { ${rst.termToString(referredDecision)} }` : ''}

      ?referrerOrganisation org:hasSubOrganization ?referredOrganisation .
      ?referredOrganisation skos:prefLabel ?eredienstLabel .
      ?besluitType skos:prefLabel ?besluitTypeLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}

        ?submission
          a meb:Submission ;
          mu:uuid ?submissionUuid ;
          nmo:sentDate ?dateSent ;
          dct:subject ?subject ;
          pav:createdBy ?referredOrganisation ;
          prov:generated ?formData .

        ?subject a ?what .

        ?formData
          formdata:sessionStartedAtTime | ext:sessionStartedAtTime ?sessionStarted ;
          dct:type ?besluitType .

       ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? '}' : ''}

      BIND(IRI(CONCAT("${env.WORSHIP_DECISIONS_BASE_URL}", STR(?submissionUuid))) as ?seeAlsoUrl)
      BIND(STRBEFORE(STR(?dateSent), "T") AS ?niceDateSent)
      BIND(STRBEFORE(STR(?sessionStarted), "T") AS ?niceSessionStarted)
      BIND(CONCAT(?besluitTypeLabel, " verstuurd op ", ?niceDateSent, " voor zittingsdatum ", ?niceSessionStarted) as ?displayLabel)
    }`;
}

export async function isCKB(eenheid) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${rst.termToString(eenheid)} rdf:type ere:CentraalBestuurVanDeEredienst .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function isGemeente(eenheid) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${rst.termToString(eenheid)}
        besluit:classificatie | org:classification
          BestuurseenheidClassificatieCode:5ab0e9b8a3b2ca7c5e000001 .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}
