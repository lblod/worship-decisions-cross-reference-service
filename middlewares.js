import * as qu from './query-utils';
import * as N3 from 'n3';
const { namedNode } = N3.DataFactory;

/**
 * Looks up the bestuurseenheid attached to the current session and stores it
 * as `referrerOrganisation` on the request object.
 * If the session URI isn't found, a 400 response is returned.
 */
export async function referrerOrganisation(req, res, next) {
  const sessionUri = req.headers['mu-session-id'];
  if (!sessionUri) {
    return res.status(400).json({
      error:
        'Missing mu-session-id header. This call should go through mu-identifier.',
    });
  }
  const session = namedNode(sessionUri);

  let referrerOrganisation;
  try {
    referrerOrganisation = await qu.bestuurseenheidForSession(session);
  } catch (error) {
    console.log(error);
    return next(error);
  }

  if (!referrerOrganisation) {
    return res.status(400).json({
      error: 'No eenheid found for mu-session-id. Aborting',
    });
  }

  req.referrerOrganisation = referrerOrganisation;
  next();
}
