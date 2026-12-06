const {build} = require('../package.json');

if (process.env.SLATE_SIGN_WINDOWS !== 'true') {
  module.exports = build;
} else {
  const required = name => {
    const value = process.env[name]?.trim();
    if (!value) throw new Error(`Windows signing requires ${name}.`);
    return value;
  };

  const endpoint = new URL(required('SLATE_SIGNING_ENDPOINT'));
  if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.codesigning.azure.net') || endpoint.origin + '/' !== endpoint.href) {
    throw new Error('Use the regional Azure Artifact Signing HTTPS endpoint.');
  }

  module.exports = {
    ...build,
    forceCodeSigning: true,
    win: {
      ...build.win,
      signExecutable: true,
      azureSignOptions: {
        endpoint: endpoint.origin,
        codeSigningAccountName: required('SLATE_SIGNING_ACCOUNT'),
        certificateProfileName: required('SLATE_SIGNING_PROFILE'),
        publisherName: required('SLATE_SIGNING_PUBLISHER')
      }
    }
  };
}
