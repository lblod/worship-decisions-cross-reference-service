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

      const isVerifiedCKB = await qu.verifyCKBToEB(
        referrerOrganisation,
        referredOrganisation,
      );
      if (!isVerifiedCKB)
        throw new Error(
          `CKB ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}.`,
        );
      query = qu.prepareQueryWithoutCKB(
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

        const isVerifiedOrgCKBToEB = await qu.verifyOrganisationToEBWithCKB(
          referrerOrganisation,
          ckb,
          referredOrganisation,
        );
        if (!isVerifiedOrgCKBToEB)
          throw new Error(
            `Organisatian ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}, via CKB ${rst.termToString(ckb)}.`,
          );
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
        const isVerifiedOrgToEB = await qu.verifyOrganisationToEBWithoutCKB(
          referrerOrganisation,
          referredOrganisation,
        );
        if (!isVerifiedOrgToEB)
          throw new Error(
            `Organization ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}.`,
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
    const referrerDecisionType = namedNode(req.query.forDecisionType);
    const referredDecision = namedNode(req.query.forRelatedDecision);
    const referredOrganisation =
      await qu.getEenheidForDecision(referredDecision);
    const referrerOrganisation = req.referrerOrganisation;

    if (referredDecision?.value && !referrerDecisionType?.value) {
      return res.status(400).json({
        error:
          'Missing required query parameters. Both "forDecision" and "forDecisionType" are required.',
      });
    }

    let query;

    if (await qu.isCKB(referrerOrganisation)) {
      const isVerifiedCKB = await qu.verifyCKBToEB(
        referrerOrganisation,
        referredOrganisation,
      );
      if (!isVerifiedCKB)
        throw new Error(
          `CKB ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}.`,
        );
      query = qu.prepareQueryWithoutCKB(
        referrerOrganisation, // CKB
        referredOrganisation, // EB
        undefined, // EB Decision Type
        referredDecision, // EB Decision
      );
    } else {
      const isCkbRelevant =
        await qu.isCkbRelevantForDecisionType(referrerDecisionType);

      if (isCkbRelevant) {
        // Figure out to what CKB the administrative unit (= the EB) is related to
        const ckb = await qu.getRelatedToActiveCKB(referredOrganisation);
        // TODO: re-implement the BYPASS
        // if (env.BYPASS_HOP_CENTRAAL_BESTUUR) {
        //   console.warn(
        //     'Skipping extra hop centraal bestuur. This should only be used in development mode.',
        //   );
        //   ckb = undefined;
        // }
        const isVerifiedOrgCKBToEB = await qu.verifyOrganisationToEBWithCKB(
          referrerOrganisation,
          ckb,
          referredOrganisation,
        );
        if (!isVerifiedOrgCKBToEB)
          throw new Error(
            `Organisatian ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}, via CKB ${rst.termToString(ckb)}.`,
          );
        query = qu.prepareQueryWithCKB(
          referrerOrganisation, // Gemeente
          referredOrganisation, // EB
          ckb,
          undefined, // CKB Decision type
          referredDecision, // EB Decision Type
        );
      } else {
        const isVerifiedOrgToEB = await qu.verifyOrganisationToEBWithoutCKB(
          referrerOrganisation,
          referredOrganisation,
        );
        if (!isVerifiedOrgToEB)
          throw new Error(
            `Organization ${rst.termToString(referrerOrganisation)} is not allowed to refer to documents of worship organisation ${rst.termToString(referredOrganisation)}.`,
          );
        query = qu.prepareQueryWithoutCKB(
          referrerOrganisation, // Gemeente
          referredOrganisation, // EB
          undefined, // EB Decision Type
          referredDecision, // EB Decision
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
