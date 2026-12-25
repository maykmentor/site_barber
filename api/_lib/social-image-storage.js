const crypto = require('crypto');

const SOCIAL_IMAGE_BUCKET = 'seo-assets';

function getSocialImageDirectory(configId) {
    const value = String(configId || 'barber_config');
    const hash = crypto.createHash('sha256').update(value).digest('hex').slice(0, 8);
    const slug = value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'barber-config';
    return `${slug}-${hash}`;
}

module.exports = {
    SOCIAL_IMAGE_BUCKET,
    getSocialImageDirectory
};
