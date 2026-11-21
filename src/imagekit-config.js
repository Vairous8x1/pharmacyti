export const imageKitConfig = {
  urlEndpoint: import.meta.env.VITE_IMAGEKIT_URL_ENDPOINT || '',
  publicKey: import.meta.env.VITE_IMAGEKIT_PUBLIC_KEY || ''
};

export const imageKitReady = Boolean(imageKitConfig.urlEndpoint && imageKitConfig.publicKey);
