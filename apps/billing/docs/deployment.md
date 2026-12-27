# Deployment

[deploy-billing.yml](../../../.github/workflows/deploy-billing.yml) deploys the functions, the Firestore rules and indexes
and the storage rules after a push to `preview` that changes this folder. It never passes `--force` to the Firebase CLI:

- A function that exists online but not in the code stops the deployment. Delete it yourself with `firebase functions:delete`.
- An index that exists online but not in `firestore.indexes.json` stays, with a notice in the log.
- Rules have no such check. The files here replace the online rules, including changes made in the console.

Environment variables that are set on a function online stay as they are, as long as `release/` holds no `.env` file.

## First setup

You need a Firebase project on the Blaze plan with Authentication, Firestore and Storage enabled, `gcloud`, and the Firebase
CLI, which this folder installs as `node_modules/.bin/firebase`. Your own account needs the Owner role for this part.

1. Set the ID of the project as the variable `FIREBASE_PROJECT_ID` of the GitHub repository. All workflows read it from there.
2. Create both secrets. [Stripe subscriptions](stripe-billing.md) explains the values. Without Stripe, enter
   the output of `openssl rand -hex 32`, a new one for each. The webhook accepts every event that is signed with its secret,
   so a word that can be guessed lets anyone forge events.

   ```sh
   firebase functions:secrets:set STRIPE_BILLING_WEBHOOK_SECRET --project "$PROJECT_ID"
   firebase functions:secrets:set STRIPE_BILLING_API_KEY --project "$PROJECT_ID"
   ```

3. Write the document `billing/config` in Firestore, as in the [sample](stripe-billing.md#billingconfig-sample-with-placeholders).
   Its plan `free` is required: without it, the account requests of new users fail until it exists.
4. Deploy once from your machine. This first deployment enables the Google APIs, makes the functions public and lets them read the secrets.

   ```sh
   node --run release
   firebase login
   firebase deploy --only functions,firestore,storage --project "$PROJECT_ID"
   ```

   Answer its question about old container images, or run `firebase functions:artifacts:setpolicy --project "$PROJECT_ID"`.
   Without a policy, the workflow fails at its end although the functions are deployed.

### Sign-in of the workflow

The workflow uses Workload Identity Federation: Google trusts the identity that GitHub gives to a job of your repository, so
no key is stored. Only `deploy-billing.yml` on the branch `preview` in the environment `billing-preview` is accepted.

First create the environment `billing-preview` in the settings of the GitHub repository and allow only the branch `preview`
in it. GitHub would otherwise create it without that limit when the workflow first runs. Write `REPOSITORY` exactly as GitHub
shows it, in the same case. After the repository is renamed, update the condition of the provider.

```sh
PROJECT_ID=your-project
REPOSITORY=your-name/anify
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
REPOSITORY_ID="$(gh api "repos/$REPOSITORY" --jq .id)"
DEPLOYER="billing-deploy@$PROJECT_ID.iam.gserviceaccount.com"
# The account that the functions run as, known after the first deployment
RUNTIME="$(gcloud run services describe api --region us-central1 --project "$PROJECT_ID" --format='value(spec.template.spec.serviceAccountName)')"

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project "$PROJECT_ID"
gcloud iam service-accounts create billing-deploy --project "$PROJECT_ID"
for role in firebase.admin secretmanager.viewer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$DEPLOYER" --role "roles/$role" --condition None
done
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME" --project "$PROJECT_ID" --role roles/iam.serviceAccountUser \
  --member "serviceAccount:$DEPLOYER"

gcloud iam workload-identity-pools create github --location global --project "$PROJECT_ID"
gcloud iam workload-identity-pools providers create-oidc anify --location global --project "$PROJECT_ID" \
  --workload-identity-pool github --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping 'google.subject=assertion.sub,attribute.repository_id=assertion.repository_id' \
  --attribute-condition "assertion.repository_id == '$REPOSITORY_ID' && assertion.ref == 'refs/heads/preview' && assertion.environment == 'billing-preview' && assertion.workflow_ref == '$REPOSITORY/.github/workflows/deploy-billing.yml@refs/heads/preview'"
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER" --project "$PROJECT_ID" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPOSITORY_ID"

gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --repo "$REPOSITORY" --body "$DEPLOYER"
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --repo "$REPOSITORY" \
  --body "projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/anify"
```

Both variables are visible in the logs of the workflow. They name the project and the account, and give no access on their own.

## Going back

Revert the commit on `dev`, wait for Verify, and move `preview` forward to it. This deploys the earlier functions and rules
together and keeps the branches in order.

When that takes too long, send the traffic of a function back to its previous revision first. The service names are in lower case.

```sh
gcloud run revisions list --service api --region us-central1 --project "$PROJECT_ID"
gcloud run services update-traffic api --region us-central1 --project "$PROJECT_ID" --to-revisions REVISION=100
```

The service then stays on that revision. After the revert is deployed, return it to the newest one:

```sh
gcloud run services update-traffic api --region us-central1 --project "$PROJECT_ID" --to-latest
```

The other service is `stripebillingwebhook`. Earlier rules are in the history of the Firebase console, under Firestore and Storage.
Data that a function has written stays in either case.
