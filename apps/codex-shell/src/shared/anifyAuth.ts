const ANIFY_LOGIN_REQUIRED_CODE = "ANIFY_LOGIN_REQUIRED";

export type AnifyLoginRequiredResponse = {
  error: string;
  code: typeof ANIFY_LOGIN_REQUIRED_CODE;
  action: "open_login_url";
  loginUrl: string;
};

export function anifyLoginRequiredPayload(
  webOrigin: string,
  error = "Anify login required.",
): AnifyLoginRequiredResponse {
  return {
    error,
    code: ANIFY_LOGIN_REQUIRED_CODE,
    action: "open_login_url",
    loginUrl: `${webOrigin}/login`,
  };
}
