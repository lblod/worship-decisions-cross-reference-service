import * as mu from 'mu';
import * as env from './env';
import * as rst from 'rdf-string-ttl';
import * as sjp from 'sparqljson-parse';
import * as N3 from 'n3';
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
    throw new Error(
      `Unexpected result fetching bestuurseenheid from session ${rst.termToString(session)}`,
    );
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

export async function getRelatedCKB(eenheid) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    SELECT DISTINCT ?ckb
    WHERE {
      ?ckb
        org:hasSubOrganization ${rst.termToString(eenheid)} ;
        rdf:type ere:CentraalBestuurVanDeEredienst .
    }
    LIMIT 1`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  return parsedResults[0]?.ckb;
}

export async function isCKBActive(ckb) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${rst.termToString(ckb)}
        rdf:type ere:CentraalBestuurVanDeEredienst ;
        regorg:orgStatus concepts:63cc561de9188d64ba5840a42ae8f0d6 .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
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

export async function isCKB(eenheid) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${rst.termToString(eenheid)} rdf:type ere:CentraalBestuurVanDeEredienst .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function verifyCKBToEB(ckb, worship_organisation) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${worship_organisation ? `VALUES ?eredienst { ${rst.termToString(worship_organisation)} }` : ''}
      ${ckb ? `VALUES ?ckb { ${rst.termToString(ckb)} }` : ''}
      ?ckb org:hasSubOrganization ?eredienst .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function verifyOrganisationToEBWithCKB(
  organisation,
  ckb,
  worship_organisation,
) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${organisation ? `VALUES ?eenheid { ${rst.termToString(organisation)} }` : ''}
      ${worship_organisation ? `VALUES ?eredienst { ${rst.termToString(worship_organisation)} }` : ''}
      ${ckb ? `VALUES ?ckb { ${rst.termToString(ckb)} }` : ''}

      ?betrokkenBestuur org:organization ?eredienst .
      ?eenheid ere:betrokkenBestuur ?betrokkenBestuur .
      ?ckb org:hasSubOrganization ?eredienst .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function verifyOrganisationToEBWithoutCKB(
  organisation,
  worship_organisation,
) {
  const queryStr = `
    ${env.SPARQL_PREFIXES}
    ASK {
      ${organisation ? `VALUES ?eenheid { ${rst.termToString(organisation)} }` : ''}
      ${worship_organisation ? `VALUES ?eredienst { ${rst.termToString(worship_organisation)} }` : ''}

      ?betrokkenBestuur org:organization ?eredienst .
      ?eenheid ere:betrokkenBestuur ?betrokkenBestuur .
    }`;
  const response = await mu.query(queryStr, { sudo: env.USE_SUDO_QUERIES });
  return sparqlJsonParser.parseJsonBoolean(response);
}

export async function searchDocumentsWithCKB(
  referrerOrganisation, // Gemeente
  referredOrganisation, // EB
  ckb,
  ckbDecisionType,
  referredDecision, // EB Decision
) {
  const query = `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?referredDecision
        rdf:type ?submissionDocumentType ;
        skos:prefLabel ?displayLabel ;
        pav:createdBy ?eredienst ;
        nmo:sentDate ?dateSent ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?eredienst skos:prefLabel ?niceIngezondenDoor .
    }
    WHERE {
      VALUES ?eenheid { ${rst.termToString(referrerOrganisation)} }
      VALUES ?eredienst { ${rst.termToString(referredOrganisation)} }
      VALUES ?ckb { ${rst.termToString(ckb)} }
      ${ckbDecisionType ? `VALUES ?besluitType { ${rst.termToString(ckbDecisionType)} }` : ''}
      ${referredDecision ? `VALUES ?referredDecision { ${rst.termToString(referredDecision)} }` : ''}

      ?eredienst skos:prefLabel ?eredienstLabel .
      ?ckb skos:prefLabel ?ckbLabel .
      ?besluitType skos:prefLabel ?besluitTypeLabel .
      ?referredDecisionType skos:prefLabel ?referredDecisionTypeLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}
        ?submission
          rdf:type meb:Submission ;
          pav:createdBy ?ckb ;
          nmo:sentDate ?dateSent ;
          mu:uuid ?submissionUuid ;
          prov:generated ?formData .
        ?formData
          dct:type ?besluitType ;
          dct:relation ?referredDecision .
        ?referredSubmission
          dct:subject ?referredDecision ;
          pav:createdBy ?eredienst ;
          prov:generated ?referredFormData .
        ?referredFormData ext:decisionType ?referredDecisionType .
        ?referredDecision rdf:type ?submissionDocumentType .
      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? '}' : ''}

      BIND(CONCAT(?ckbLabel, " namens ", ?eredienstLabel) as ?niceIngezondenDoor)
      BIND(IRI(CONCAT("${env.WORSHIP_DECISIONS_BASE_URL}", STR(?submissionUuid))) as ?seeAlsoUrl)
      BIND(STRBEFORE(STR(?dateSent), "T") AS ?niceDateSent)
      BIND(CONCAT(?referredDecisionTypeLabel, " van ", ?eredienstLabel, " gebundeld en verstuurd door ", ?ckbLabel, " op ", ?niceDateSent) as ?displayLabel)
    }`;

  const response = await mu.query(query, { sudo: env.USE_SUDO_QUERIES });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  const resultStore = new N3.Store();
  parsedResults.forEach((res) => {
    // .s, .p, and .o because that is how CONSTRUCT queries deliver the
    // properties.
    resultStore.addQuad(res.s, res.p, res.o);
  });
  return resultStore;
}

export async function searchDocuments(
  referrerOrganisation,
  referredOrganisation,
  referredDecisionType,
  referredDecision,
) {
  const query = `
    ${env.SPARQL_PREFIXES}
    CONSTRUCT {
      ?submissionDocument
        rdf:type ?submissionDocumentType ;
        skos:prefLabel ?displayLabel ;
        nmo:sentDate ?dateSent ;
        formdata:sessionStartedAtTime ?sessionStarted ;
        pav:createdBy ?referredOrganisation ;
        rdfs:seeAlso ?seeAlsoUrl .
      ?referredOrganisation skos:prefLabel ?eredienstLabel .
    } WHERE {
      VALUES ?referrerOrganisation { ${rst.termToString(referrerOrganisation)} }
      VALUES ?referredOrganisation { ${rst.termToString(referredOrganisation)} }
      ${referredDecisionType ? `VALUES ?besluitType { ${rst.termToString(referredDecisionType)} }` : ''}
      ${referredDecision ? `VALUES ?submissionDocument { ${rst.termToString(referredDecision)} }` : ''}

      ?referredOrganisation skos:prefLabel ?eredienstLabel .
      ?besluitType skos:prefLabel ?besluitTypeLabel .

      ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? 'GRAPH ?g {' : ''}
        ?submission
          rdf:type meb:Submission ;
          mu:uuid ?submissionUuid ;
          nmo:sentDate ?dateSent ;
          dct:subject ?submissionDocument ;
          pav:createdBy ?referredOrganisation ;
          prov:generated ?formData .

        ?submissionDocument rdf:type ?submissionDocumentType .

        ?formData
          formdata:sessionStartedAtTime | ext:sessionStartedAtTime ?sessionStarted ;
          dct:type ?besluitType .
       ${env.SCOPE_SUBMISSIONS_TO_ONE_GRAPH ? '}' : ''}

      BIND(IRI(CONCAT("${env.WORSHIP_DECISIONS_BASE_URL}", STR(?submissionUuid))) as ?seeAlsoUrl)
      BIND(STRBEFORE(STR(?dateSent), "T") AS ?niceDateSent)
      BIND(STRBEFORE(STR(?sessionStarted), "T") AS ?niceSessionStarted)
      BIND(CONCAT(?besluitTypeLabel, " verstuurd op ", ?niceDateSent, " voor zittingsdatum ", ?niceSessionStarted) as ?displayLabel)
    }`;

  const response = await mu.query(query, { sudo: env.USE_SUDO_QUERIES });
  const parsedResults = sparqlJsonParser.parseJsonResults(response);
  const resultStore = new N3.Store();
  parsedResults.forEach((res) => {
    // .s, .p, and .o because that is how CONSTRUCT queries deliver the
    // properties.
    resultStore.addQuad(res.s, res.p, res.o);
  });
  return resultStore;
}
