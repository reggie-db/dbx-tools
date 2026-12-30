import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  discoverBrandAssets,
  discoverMobileAppVisuals,
  discoverPagePhotos,
} from "../src/assets.ts";

describe("brand asset discovery", () => {
  it("extracts a first-party inline vector logo ahead of social metadata", () => {
    const assets = discoverBrandAssets(
      `<meta property="og:image" content="/favicon.ico">
       <div class="brand-logo"><a href="/"><svg viewBox="0 0 200 50"><script>alert(1)</script><path d="M0 0h200v50H0z" fill="#e2231a"/></svg></a></div>`,
      "https://example.com/",
    );
    assert.match(assets.logo.light, /^data:image\/svg\+xml;base64,/);
    const vector = Buffer.from(assets.logo.light.split(",")[1]!, "base64").toString();
    assert.match(vector, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.match(vector, /#e2231a/);
    assert.doesNotMatch(vector, /script|alert/);
  });

  it("resolves first-party icon, logo, and JSON-LD references", () => {
    const assets = discoverBrandAssets(
      `
        <html>
          <head>
            <link rel="icon" href="/assets/icon.svg">
            <script type="application/ld+json">
              {
                "@type":"Organization",
                "url":"https://example.com/",
                "logo":{"contentUrl":"/assets/logo.svg"}
              }
            </script>
          </head>
        </html>
      `,
      "https://example.com/about",
    );

    assert.equal(assets.icon.light, "https://example.com/assets/icon.svg");
    assert.equal(assets.logo.light, "https://example.com/assets/logo.svg");
    assert.equal(assets.favicon, "https://example.com/assets/icon.svg");
  });

  it("selects the highest-resolution declared favicon", () => {
    const assets = discoverBrandAssets(
      `
        <link rel="icon" sizes="16x16" href="/favicon-16.png">
        <link rel="icon" sizes="32x32" href="/favicon-32.png">
        <link rel="apple-touch-icon" sizes="180x180" href="/touch-icon.png">
        <link rel="icon" sizes="192x192" href="/favicon-192.png">
      `,
      "https://example.com/",
    );

    assert.equal(assets.icon.light, "https://example.com/favicon-192.png");
    assert.equal(assets.favicon, "https://example.com/favicon-192.png");
  });

  it("falls back to the official origin favicon without dbx-tools artwork", () => {
    const assets = discoverBrandAssets("<html></html>", "https://example.com/about");
    assert.deepEqual(assets, {
      icon: { light: "https://example.com/favicon.ico" },
      logo: { light: "https://example.com/favicon.ico" },
      favicon: "https://example.com/favicon.ico",
    });
  });

  it("uses declared logo metadata but never promotes social cards to marks", () => {
    const assets = discoverBrandAssets(
      '<meta property="og:logo" content="/assets/brand.png">',
      "https://example.com/",
    );
    assert.equal(assets.icon.light, "https://example.com/assets/brand.png");
    assert.equal(assets.favicon, "https://example.com/assets/brand.png");

    const social = discoverBrandAssets(
      `<meta property="og:image" content="/assets/share-card.png">
       <meta name="twitter:image" content="/assets/share-card.png">
       <link rel="icon" sizes="32x32" href="/favicon-32.png">
       <img class="site-logo" src="/assets/logo.svg">`,
      "https://example.com/",
    );
    assert.equal(social.logo.light, "https://example.com/assets/logo.svg");
    assert.equal(social.icon.light, "https://example.com/favicon-32.png");
    assert.deepEqual(
      discoverBrandAssets(
        '<meta property="og:image" content="/assets/share-card.png">',
        "https://example.com/",
      ).icon.light,
      "https://example.com/favicon.ico",
    );
  });

  it("ignores cross-site edge-provider artwork from an official-page response", () => {
    const assets = discoverBrandAssets(
      '<meta property="og:image" content="https://www.akamai.com/site/logo.svg">',
      "https://www.aa.com/homePage.do",
    );
    assert.deepEqual(assets, {
      icon: { light: "https://www.aa.com/favicon.ico" },
      logo: { light: "https://www.aa.com/favicon.ico" },
      favicon: "https://www.aa.com/favicon.ico",
    });
  });
});

describe("mobile app visual discovery", () => {
  it("collects app-store metadata, structured screenshots, and responsive images", () => {
    const visuals = discoverMobileAppVisuals(
      `
        <html>
          <head>
            <meta property="og:title" content="Acme Mobile on the App Store">
            <meta property="og:image" content="/icon.png">
            <script type="application/ld+json">
              {
                "@type": "SoftwareApplication",
                "screenshot": [
                  {"contentUrl": "https://cdn.example/screen-one.webp"},
                  "https://cdn.example/screen-two.webp"
                ]
              }
            </script>
          </head>
          <body>
            <img alt="App screenshot" src="/small.png"
                 srcset="/small.png 1x, /large.png 2x">
          </body>
        </html>
      `,
      "https://apps.apple.com/us/app/acme/id123",
    );

    assert.equal(visuals.appName, "Acme Mobile");
    assert.equal(visuals.iconUrl, "https://apps.apple.com/icon.png");
    assert.deepEqual(visuals.imageUrls, [
      "https://apps.apple.com/icon.png",
      "https://apps.apple.com/large.png",
      "https://apps.apple.com/small.png",
      "https://cdn.example/screen-one.webp",
      "https://cdn.example/screen-two.webp",
    ]);
  });

  it("collects page photos once each and leaves out marks and navigation art", () => {
    assert.deepEqual(
      discoverPagePhotos(
        `
          <meta property="og:image" content="https://acme.example/social/store.jpg">
          <meta property="og:image:alt" content="Our stores">
          <nav><img src="/menu-promo.jpg"></nav>
          <img src="/assets/logo_blue.png">
          <img src="/tracking.gif">
          <img alt="Company wordmark" src="/a.jpg">
          <picture>
            <source srcset="/small/crew.jpg 400w, /large/crew.jpg 1600w">
            <img alt="  A crew at
              the counter " src="/small/crew.jpg">
          </picture>
          <img src="/thumb/crew.jpg?w=200">
          <figure><img data-src="/lobby.webp"><figcaption>The new lobby</figcaption></figure>
        `,
        "https://acme.example/about",
      ),
      [
        { url: "https://acme.example/large/crew.jpg", alt: "A crew at the counter" },
        { url: "https://acme.example/lobby.webp", alt: "The new lobby" },
        { url: "https://acme.example/social/store.jpg", alt: "Our stores" },
      ],
    );
  });

  it("extracts the largest Apple picture icon instead of its placeholder image", () => {
    const visuals = discoverMobileAppVisuals(
      `
        <meta property="og:title" content="American Airlines on the App Store">
        <img alt="" class="capability-icon" src="/assets/images/supports/supports-Wallet@2x.png">
        <picture class="artwork-component">
          <source sizes="200px" srcset="https://is1-ssl.mzstatic.com/image/thumb/app/200x200Icon.webp 200w, https://is1-ssl.mzstatic.com/image/thumb/app/400x400Icon.webp 400w" type="image/webp">
          <img alt="" class="artwork-component__image" src="/assets/artwork/1x1.gif" width="200" height="200">
        </picture>
      `,
      "https://apps.apple.com/us/app/american-airlines/id382698565",
    );

    assert.equal(visuals.iconUrl, "https://is1-ssl.mzstatic.com/image/thumb/app/400x400Icon.webp");
    assert.deepEqual(visuals.imageUrls, [
      "https://is1-ssl.mzstatic.com/image/thumb/app/400x400Icon.webp",
    ]);
  });

  it("keeps only the primary Google Play icon and labeled screenshots", () => {
    const visuals = discoverMobileAppVisuals(
      `
        <meta property="og:title" content="American Airlines - Apps on Google Play">
        <img alt="Icon image" itemprop="image" src="https://play-lh.googleusercontent.com/app=w480-h960-rw">
        <img alt="Share icon" src="https://play-lh.googleusercontent.com/share=s40-rw">
        <img alt="Icon image" src="https://play-lh.googleusercontent.com/related=s40-rw">
        <img alt="Content rating" itemprop="image" src="https://play-lh.googleusercontent.com/rating=s76-rw">
        <img alt="Screenshot 1 of 2" itemprop="image" src="https://play-lh.googleusercontent.com/screen-one=w1052-h592-rw">
        <img alt="Screenshot 2 of 2" itemprop="image" src="https://play-lh.googleusercontent.com/screen-two=w1052-h592-rw">
      `,
      "https://play.google.com/store/apps/details?id=com.aa.android",
    );

    assert.equal(visuals.iconUrl, "https://play-lh.googleusercontent.com/app=w480-h960-rw");
    assert.deepEqual(visuals.imageUrls, [
      "https://play-lh.googleusercontent.com/app=w480-h960-rw",
      "https://play-lh.googleusercontent.com/screen-one=w1052-h592-rw",
      "https://play-lh.googleusercontent.com/screen-two=w1052-h592-rw",
    ]);
  });

  it("rejects non-HTTPS image references", () => {
    const visuals = discoverMobileAppVisuals(
      '<meta property="og:image" content="http://insecure.example/icon.png">',
      "https://play.google.com/store/apps/details?id=example",
    );
    assert.deepEqual(visuals.imageUrls, []);
  });
});
