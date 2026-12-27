// Leave server empty and each visitor uses their own Anthropic API key.
// Or put the address of your Cloudflare copy here, for example 'https://ipo-prospectus-analyser.yourname.workers.dev',
// and visitors need no key: the analyses are paid from your account. See README.md.
// Never put an API key in this file. Everyone can read it.
window.CONFIG = { server: '', model: 'claude-opus-5-6' };
