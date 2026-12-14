import { os } from "@orpc/server";
import { Temporal } from "temporal-polyfill";

import { AppError } from "../server/app-error";
import {
  cancelDeal,
  confirmReceived,
  finalizeClaim,
  fundDeal,
  markTransferred,
  refundExpired,
} from "../server/deals/lifecycle";
import {
  createDeal,
  getDeal,
  listMine,
  listPublic,
  verifyListingEmail,
} from "../server/deals/listing";
import { submitProof } from "../server/deals/proofs";
import { createSampleEmail } from "../server/email/demo-generator";
import { getGmailAccessToken, isGmailConnected } from "../server/email/gmail";
import { claimTestnetFunds, ensureWalletRow, getWalletView } from "../server/wallet";
import { procedureSchemas as schemas } from "../shared/schemas";
import type { RequestContext } from "./context";
import { normalizeError } from "./errors";

const base = os.$context<RequestContext>().use(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    throw normalizeError(error);
  }
});

const authed = base.use(({ context, next }) => {
  if (!context.user) throw normalizeError(new AppError("UNAUTHENTICATED"));
  return next({ context: { user: context.user } });
});

const me = base
  .input(schemas.authMe.input)
  .output(schemas.authMe.output)
  .handler(async ({ context }) => {
    const { user, services } = context;
    if (!user) return { user: null, gmailConnected: false, balanceReady: false };
    const balanceReady = await ensureWalletRow(services, user.id).then(
      () => true,
      () => false,
    );
    return {
      user: { id: user.id, name: user.name, email: user.email, image: user.image },
      gmailConnected: await isGmailConnected(services.db, user.id),
      balanceReady,
    };
  });

const walletGet = authed
  .input(schemas.walletGet.input)
  .output(schemas.walletGet.output)
  .handler(({ context }) => getWalletView(context.services, context.user.id));

const walletClaimTestnetFunds = authed
  .input(schemas.walletClaimTestnetFunds.input)
  .output(schemas.walletClaimTestnetFunds.output)
  .handler(({ context }) => claimTestnetFunds(context.services, context.user.id));

const listGmailCandidates = authed
  .input(schemas.emailListGmailCandidates.input)
  .output(schemas.emailListGmailCandidates.output)
  .handler(async ({ context, input }) => {
    const { services, user } = context;
    const token = await getGmailAccessToken(
      { db: services.db, env: services.env, now: () => Temporal.Now.instant().epochMilliseconds },
      user.id,
    );
    if (!token) throw normalizeError(new AppError("GMAIL_NOT_CONNECTED"));
    return { items: await services.gmail.listCandidates(token, input.kind) };
  });

const verifyListing = authed
  .input(schemas.dealsVerifyListingEmail.input)
  .output(schemas.dealsVerifyListingEmail.output)
  .handler(({ context, input }) => verifyListingEmail(context.services, context.user, input));

const create = authed
  .input(schemas.dealsCreate.input)
  .output(schemas.dealsCreate.output)
  .handler(({ context, input }) => createDeal(context.services, context.user, input));

const getById = base
  .input(schemas.dealsGetById.input)
  .output(schemas.dealsGetById.output)
  .handler(({ context, input }) =>
    getDeal(context.services, context.user?.id ?? null, input.dealId),
  );

const listMineProcedure = authed
  .input(schemas.dealsListMine.input)
  .output(schemas.dealsListMine.output)
  .handler(({ context, input }) => listMine(context.services, context.user.id, input));

const listPublicProcedure = base
  .input(schemas.dealsListPublic.input)
  .output(schemas.dealsListPublic.output)
  .handler(({ context, input }) => listPublic(context.services, input));

const cancel = authed
  .input(schemas.dealsCancel.input)
  .output(schemas.dealsCancel.output)
  .handler(({ context, input }) => cancelDeal(context.services, context.user.id, input.dealId));

const fund = authed
  .input(schemas.dealsFund.input)
  .output(schemas.dealsFund.output)
  .handler(({ context, input }) => fundDeal(context.services, context.user.id, input));

const markTransferredProcedure = authed
  .input(schemas.dealsMarkTransferred.input)
  .output(schemas.dealsMarkTransferred.output)
  .handler(({ context, input }) =>
    markTransferred(context.services, context.user.id, input.dealId),
  );

const confirmReceivedProcedure = authed
  .input(schemas.dealsConfirmReceived.input)
  .output(schemas.dealsConfirmReceived.output)
  .handler(({ context, input }) =>
    confirmReceived(context.services, context.user.id, input.dealId),
  );

const claimWithProof = authed
  .input(schemas.dealsClaimWithProof.input)
  .output(schemas.dealsClaimWithProof.output)
  .handler(({ context, input }) => submitProof(context.services, context.user.id, input, "claim"));

const finalizeClaimProcedure = authed
  .input(schemas.dealsFinalizeClaim.input)
  .output(schemas.dealsFinalizeClaim.output)
  .handler(({ context, input }) => finalizeClaim(context.services, context.user.id, input.dealId));

const disputeWithProof = authed
  .input(schemas.dealsDisputeWithProof.input)
  .output(schemas.dealsDisputeWithProof.output)
  .handler(({ context, input }) =>
    submitProof(context.services, context.user.id, input, "dispute"),
  );

const refundExpiredProcedure = authed
  .input(schemas.dealsRefundExpired.input)
  .output(schemas.dealsRefundExpired.output)
  .handler(({ context, input }) => refundExpired(context.services, context.user.id, input.dealId));

const createSample = authed
  .input(schemas.demoCreateSampleEmail.input)
  .output(schemas.demoCreateSampleEmail.output)
  .handler(({ context, input }) => createSampleEmail(context.services, context.user, input));

export const router = {
  auth: { me },
  wallet: { get: walletGet, claimTestnetFunds: walletClaimTestnetFunds },
  email: { listGmailCandidates },
  deals: {
    verifyListingEmail: verifyListing,
    create,
    getById,
    listMine: listMineProcedure,
    listPublic: listPublicProcedure,
    cancel,
    fund,
    markTransferred: markTransferredProcedure,
    confirmReceived: confirmReceivedProcedure,
    claimWithProof,
    finalizeClaim: finalizeClaimProcedure,
    disputeWithProof,
    refundExpired: refundExpiredProcedure,
  },
  demo: { createSampleEmail: createSample },
};

export type Router = typeof router;
