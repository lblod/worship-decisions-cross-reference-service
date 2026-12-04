import { app } from 'mu';
import * as mu from 'mu';
import * as qu from './query-utils';
import * as mw from './middlewares';
import * as env from './env';
import * as rst from 'rdf-string-ttl';
import * as N3 from 'n3';
const { namedNode } = N3.DataFactory;
import * as sjp from 'sparqljson-parse';
const sparqlJsonParser = new sjp.SparqlJsonParser();

app.use(mw.referrerOrganisation);

app.get('/search-documents', async function (req, res) {
  try {
    // TODO: rename these confusing properties in the frontend.
    let referrerDecisionType = req.query.forDecisionType;
    let referredOrganisation = req.query.forEenheid;
    if (!referrerDecisionType || !referredOrganisation) {
      return res.status(400).json({
        error:
          'Missing required query parameters. Please provide "forDecisionType" and "forEenheid".',
      });
    }
    referrerDecisionType = namedNode(referrerDecisionType);
    referredOrganisation = namedNode(referredOrganisation);

    const referrerOrganisation = req.referrerOrganisation;
    const referrerOrgType = await qu.getOrganisationType(referrerOrganisation);
    let referredOrgType = await qu.getOrganisationType(referredOrganisation);

    let query;

    if (await qu.isCKB(referrerOrganisation)) {
      const referredDecisionType = await qu.getReferredDecisionType(
        referrerDecisionType,
        referrerOrgType,
        referredOrgType,
      );

      if (!referredDecisionType) {
        return res.status(400).json({
          error: `No related document/decisionType found ${rst.termToString(referrerDecisionType)}. Aborting`,
        });
      }

      query = qu.prepareCKBSearchQuery(
        referrerOrganisation, // CKB
        referredOrganisation, // EB
        referredDecisionType, // EB Decision Type
      );
    } else {
      // Check if it is relevant to fetch the CKB related to the submission
      // based on decision type
      const isCkbRelevant =
        await qu.isCkbRelevantForDecisionType(referrerDecisionType);
      let ckb, ckbDecisionType, ckbType;

      if (isCkbRelevant) {
        // Figure out to what CKB the administrative unit (= the EB) is related to
        ckb = await qu.getRelatedToActiveCKB(referredOrganisation);
        // TODO: re-implement the BYPASS
        // if (env.BYPASS_HOP_CENTRAAL_BESTUUR) {
        //   console.warn(
        //     'Skipping extra hop centraal bestuur. This should only be used in development mode.',
        //   );
        //   ckb = undefined;
        // }
        ckbType = await qu.getOrganisationType(ckb);
        // TODO: what if CKB is not correctly set up for this EB (has happened). Provide error message.
        ckbDecisionType = await qu.getReferredDecisionType(
          referrerDecisionType,
          referrerOrgType,
          ckbType,
        );
        if (!ckbDecisionType) {
          return res.status(400).json({
            error: `No related document/decisionType found ${rst.termToString(referrerDecisionType)}. Aborting`,
          });
        }
        query = qu.prepareQueryWithCKB(
          referrerOrganisation, // Gemeente
          referredOrganisation, // EB
          ckb,
          ckbDecisionType, // CKB Decision type
        );
      } else {
        const referredDecisionType = await qu.getReferredDecisionType(
          referrerDecisionType,
          referrerOrgType,
          referredOrgType,
        );
        query = qu.prepareQueryWithoutCKB(
          referrerOrganisation, // Gemeente
          referredOrganisation, // EB
          referredDecisionType, // EB Decision Type
        );
      }
    }

    // TODO: Here we could add a hook to connect to vendor-API if we need to.
    const response = await mu.query(query, { sudo: env.USE_SUDO_QUERIES });
    const parsedResults = sparqlJsonParser.parseJsonResults(response);
    const tripleWriter = new N3.Writer();
    // .s, .p, and .o because that is how CONSTRUCT queries deliver the
    // properties.
    parsedResults.forEach((triple) => {
      tripleWriter.addQuad(triple.s, triple.p, triple.o);
    });
    const triples = await new Promise((resolve, reject) => {
      tripleWriter.end((err, result) => {
        if (err) reject(err);
        resolve(result);
      });
    });
    res.set('Content-Type', 'text/turtle');
    res.send(triples);
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: error.message });
  }
});

app.get('/document-information', async function (req, res) {
  try {
    const referrerDecisionType = req.query.forDecisionType;
    const forDecision = req.query.forRelatedDecision;
    const referredOrganisation = await qu.getEenheidForDecision(forDecision);

    const isLoggedInAsGemeente = await qu.isGemeente(req.referrerOrganisation);
    const isSubmissionSentByCKB =
      await qu.isDecisionTypeFromCKB(referrerDecisionType);

    const referrerOrgType = await qu.getOrganisationType(
      req.referrerOrganisation,
    );
    let referredOrgType = await qu.getOrganisationType(referredOrganisation);

    let ckbUri;
    let referredDecisionType;

    /*
      When logged in as a municipality and opening a submission sent by that
      municipality, we need extra info on whether a CKB exists between the EB
      and the municipality to pick the correct mapping and triples.

      We exclude the case where, when logged in as a municipality, the user
      opens a submission that the municipality can view BUT that has been
      submitted by a different administrative units (in practice, it will
      always be a CKB).
    */
    if (isLoggedInAsGemeente && !isSubmissionSentByCKB) {
      if (forDecision && !referrerDecisionType) {
        return res.status(400).json({
          error:
            'Missing required query parameters. Both "forDecision" and "forDecisionType" are required.',
        });
      }

      const isCkbRelevant =
        await qu.isCkbRelevantForDecisionType(referrerDecisionType);

      if (isCkbRelevant) {
        // Figure out whether the administrative unit is related to a CKB or is a CKB itself
        ckbUri = await qu.getRelatedToActiveCKB(referredOrganisation);

        if (env.BYPASS_HOP_CENTRAAL_BESTUUR) {
          console.warn(
            'Skipping extra hop centraal bestuur. This should only be used in development mode.',
          );
          ckbUri = null;
        }

        if (ckbUri) referredOrgType = await qu.getOrganisationType(ckbUri);
      }

      referredDecisionType = await qu.getReferredDecisionType(
        referrerDecisionType,
        referrerOrgType,
        referredOrgType,
      );
    }

    const query = qu.prepareQuery(
      undefined,
      referredOrganisation,
      ckbUri,
      referredDecisionType,
      forDecision,
    );

    // TODO: Here we could add a hook to connect to vendor-API if we need to.
    const response = await mu.query(query, { sudo: env.USE_SUDO_QUERIES });
    const parsedResults = sparqlJsonParser.parseJsonResults(response);
    const tripleWriter = new N3.Writer();
    // .s, .p, and .o because that is how CONSTRUCT queries deliver the
    // properties.
    parsedResults.forEach((triple) => {
      tripleWriter.addQuad(triple.s, triple.p, triple.o);
    });
    const triples = await new Promise((resolve, reject) => {
      tripleWriter.end((err, result) => {
        if (err) reject(err);
        resolve(result);
      });
    });
    res.set('Content-Type', 'text/turtle');
    res.send(triples);
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: error.message });
  }
});
