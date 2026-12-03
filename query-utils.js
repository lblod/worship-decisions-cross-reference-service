import * as mu from 'mu';
import * as env from './env';

export async function bestuurseenheidForSession(sessionUri) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?bestuurseenheid ?uuid
    WHERE {
      ${mu.sparqlEscapeUri(sessionUri)} ext:sessionGroup ?bestuurseenheid .
      ?bestuurseenheid
        rdf:type besluit:Bestuurseenheid ;
        mu:uuid ?uuid .
    }
    LIMIT 1`;

  let result = await mu.query(queryStr, { sudo: true });

  if (result.results.bindings.length == 1) {
    return result.results.bindings[0].bestuurseenheid.value;
  } else {
    throw `Unexpected result fetching bestuurseenheid from session ${sessionUri}`;
  }
}

export async function getOrganisationType(organisation) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?code
    WHERE {
      ${mu.sparqlEscapeUri(organisation)} besluit:classificatie ?code .
      ?code rdf:type organisatie:BestuurseenheidClassificatieCode .
    }
    LIMIT 1`,
    { sudo: env.USE_SUDO_QUERIES },
  );

  if (response?.results?.bindings?.length) {
    return response.results.bindings[0].code.value;
  }
}

export async function getRelatedToActiveCKB(eenheidUri) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?ckb
    WHERE {
      ?ckb
        org:hasSubOrganization ${mu.sparqlEscapeUri(eenheidUri)} ;
        rdf:type ere:CentraalBestuurVanDeEredienst ;
        regorg:orgStatus concepts:63cc561de9188d64ba5840a42ae8f0d6 .
    }
    LIMIT 1`;
  const result =
    (await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES }))?.results
      ?.bindings || [];
  return result[0]?.ckb?.value;
}

export async function getEenheidForDecision(decisionUri) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?eenheid
    WHERE {
      ?submission
        dct:subject ${mu.sparqlEscapeUri(decisionUri)} ;
        pav:createdBy ?eenheid .
    }
    LIMIT 1`;
  const result =
    (await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES }))?.results
      ?.bindings || [];
  return result[0]?.eenheid?.value;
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
        rdfs:domain ${mu.sparqlEscapeUri(referrerDecisionType)} ;
        rdfs:range ?referredDecisionType ;
        lblodBesluit:decidableBy ${mu.sparqlEscapeUri(referrerOrgType)} ;
        lblodBesluit:referredDecidableBy ${mu.sparqlEscapeUri(referredOrgType)} .
    }
    LIMIT 1`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  if (response?.results?.bindings?.length) {
    return response.results.bindings[0].referredDecisionType.value;
  }
}

export async function isCkbRelevantForDecisionType(decisionType) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    ASK {
      ?rule
        rdf:type ref:ReferencingRule ;
        rdfs:domain ${mu.sparqlEscapeUri(decisionType)} ;
        lblodBesluit:referredDecidableBy BestuurseenheidClassificatieCode:f9cac08a-13c1-49da-9bcb-f650b0604054 .
    }`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  return response.boolean;
}

export async function isDecisionTypeFromCKB(decisionType) {
  const response = await mu.query(
    `
    ${env.SPARQL_PREFIXES}
    ASK {
      ?rule
        rdf:type ref:ReferencingRule ;
        rdfs:domain ${mu.sparqlEscapeUri(decisionType)} ;
        lblodBesluit:decidableBy BestuurseenheidClassificatieCode:f9cac08a-13c1-49da-9bcb-f650b0604054 .
    }`,
    { sudo: env.USE_SUDO_QUERIES },
  );
  return response.boolean;
}

export function prepareQuery(
  fromEenheid,
  forEenheid,
  ckbUri,
  decisionType,
  forDecision,
) {
  let query;

  if (ckbUri) {
    query = `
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
        ${fromEenheid ? `VALUES ?eenheid { ${mu.sparqlEscapeUri(fromEenheid)} }` : ''}
        ${forEenheid ? `VALUES ?eredienst { ${mu.sparqlEscapeUri(forEenheid)} }` : ''}
        ${decisionType ? `VALUES ?besluitType { ${mu.sparqlEscapeUri(decisionType)} }` : ''}
        ${forDecision ? `VALUES ?childDecision { ${mu.sparqlEscapeUri(forDecision)} }` : ''}
        ${ckbUri ? `VALUES ?ckb { ${mu.sparqlEscapeUri(ckbUri)} }` : ''}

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
  } else {
    query = `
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
        ${fromEenheid ? `VALUES ?eenheid { ${mu.sparqlEscapeUri(fromEenheid)} }` : ''}
        ${forEenheid ? `VALUES ?eredienst { ${mu.sparqlEscapeUri(forEenheid)} }` : ''}
        ${decisionType ? `VALUES ?besluitType { ${mu.sparqlEscapeUri(decisionType)} }` : ''}
        ${forDecision ? `VALUES ?subject { ${mu.sparqlEscapeUri(forDecision)} }` : ''}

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
  }
  return query;
}

export function prepareCKBSearchQuery(fromEenheid, forEenheid, decisionType) {
  return `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?subject a ?what;
        skos:prefLabel ?displayLabel ;
        nmo:sentDate ?dateSent ;
        formdata:sessionStartedAtTime ?sessionStarted ;
        pav:createdBy ?forEenheid ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?forEenheid skos:prefLabel ?eredienstLabel .
    } WHERE {
      VALUES ?forEenheid { ${mu.sparqlEscapeUri(forEenheid)} }
      VALUES ?fromEenheid { ${mu.sparqlEscapeUri(fromEenheid)} }
      VALUES ?besluitType { ${mu.sparqlEscapeUri(decisionType)} }

      ?fromEenheid org:hasSubOrganization ?forEenheid .
      ?forEenheid skos:prefLabel ?eredienstLabel .
      ?besluitType skos:prefLabel ?besluitTypeLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}

        ?submission
          a meb:Submission ;
          mu:uuid ?submissionUuid ;
          nmo:sentDate ?dateSent ;
          dct:subject ?subject ;
          pav:createdBy ?forEenheid ;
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

export async function isCKB(eenheidUri) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${mu.sparqlEscapeUri(eenheidUri)} rdf:type ere:CentraalBestuurVanDeEredienst .
    }`;
  return (await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES })).boolean;
}

export async function isGemeente(eenheidUri) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${mu.sparqlEscapeUri(eenheidUri)}
        besluit:classificatie | org:classification
          BestuurseenheidClassificatieCode:5ab0e9b8a3b2ca7c5e000001 .
    }`;
  return (await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES })).boolean;
}
