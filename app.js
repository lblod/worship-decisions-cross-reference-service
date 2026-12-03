import { app } from 'mu';
import * as mu from 'mu';
import * as qu from './query-utils';
import * as mw from './middlewares';
import * as uti from './utils';
import * as env from './env';

app.use(mw.referrerOrganisation);

app.get('/hello', function (req, res) {
  res.send(
    `Hello from worship-decisions-cross-reference-service (${env.CREATOR})`,
  );
});

app.get('/search-documents', async function (req, res) {
  try {
    // TODO: rename these confusing properties in the frontend.
    const referrerDecisionType = req.query.forDecisionType;
    const referredOrganisation = req.query.forEenheid;

    if (!referrerDecisionType || !referredOrganisation) {
      return res.status(400).json({
        error:
          'Missing required query parameters. Please provide "forDecisionType" and "forEenheid".',
      });
    }

    const referrerOrganisation = req.referrerOrganisation;
    const referrerOrgType = await qu.getOrganisationType(referrerOrganisation);
    let referredOrgType = await qu.getOrganisationType(referredOrganisation);

    let query;

    if (await qu.isCKB(referrerOrganisation)) {
      const relatedDecisionType = await qu.getReferredDecisionType(
        referrerDecisionType,
        referrerOrgType,
        referredOrgType,
      );

      if (!relatedDecisionType) {
        return uti.invalidDecisionTypeError(res, referrerDecisionType);
      }

      query = qu.prepareCKBSearchQuery(
        referrerOrganisation,
        referredOrganisation,
        relatedDecisionType,
      );
    } else {
      // Check if it is relevant to fetch the CKB related to the submission based on decision type
      const isCkbRelevant =
        await qu.isCkbRelevantForDecisionType(referrerDecisionType);
      let ckbUri, decisionType;

      if (isCkbRelevant) {
        // Figure out to what CKB the administrative unit (= the EB) is related to
        ckbUri = await qu.getRelatedToActiveCKB(referredOrganisation);
        // TODO: what if CKB is not correctly set up for this EB (has happened). Provide error message.
        if (env.BYPASS_HOP_CENTRAAL_BESTUUR) {
          console.warn(
            'Skipping extra hop centraal bestuur. This should only be used in development mode.',
          );
          ckbUri = undefined;
        }
      }

      if (ckbUri) {
        referredOrgType = await qu.getOrganisationType(ckbUri);
      }

      decisionType = await qu.getReferredDecisionType(
        referrerDecisionType,
        referrerOrgType,
        referredOrgType,
      );

      if (!decisionType) {
        return uti.invalidDecisionTypeError(res, referrerDecisionType);
      }

      query = qu.prepareQuery(
        referrerOrganisation,
        referredOrganisation,
        ckbUri,
        decisionType,
      );
    }

    // execute query
    // TODO: Here we could add a hook to connect to vendor-API if we need to.
    const triples =
      (await mu.query(query, { sudo: env.USE_SUDO_QUERIES }))?.results
        ?.bindings || [];
    return uti.sendTurtleResponse(res, triples);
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
    let decisionType;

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

      decisionType = await qu.getReferredDecisionType(
        referrerDecisionType,
        referrerOrgType,
        referredOrgType,
      );
    }

    const query = qu.prepareQuery(
      undefined,
      referredOrganisation,
      ckbUri,
      decisionType,
      forDecision,
    );

    // execute query
    // TODO: Here we could add a hook to connect to vendor-API if we need to.
    const triples =
      (await mu.query(query, { sudo: env.USE_SUDO_QUERIES }))?.results
        ?.bindings || [];
    return uti.sendTurtleResponse(res, triples);
  } catch (error) {
    console.log(error);
    return res.status(500).json({ error: error.message });
  }
});
