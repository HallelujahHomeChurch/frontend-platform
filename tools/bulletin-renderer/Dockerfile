# Build with the generated, checksum-verified bundle directory as context.
FROM node:24.22.1-trixie-slim@sha256:43b9ba1142b8dcf33fa8f922ca1be85714adc444e0586c7cf7726daaeabc1bea
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/browsers
WORKDIR /opt/bulletin-renderer
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund \
    && apt-get -o Acquire::Retries=0 update \
    && apt-get -o Acquire::Retries=0 install -y --no-install-recommends apt=3.0.4 libapt-pkg7.0=3.0.4 \
    && npx playwright install --with-deps --only-shell chromium \
    && apt-get install -y --no-install-recommends \
       login.defs=1:4.17.5-0+deb13u1 passwd=1:4.17.5-0+deb13u1 \
       libc6=2.41-12+deb13u6 libc-bin=2.41-12+deb13u6 \
       libzstd1=1.5.7+dfsg-1+deb13u1 libpcre2-8-0=10.46-1~deb13u3 libssl3t64=3.5.10-1~deb13u1 openssl-provider-legacy=3.5.10-1~deb13u1 zlib1g=1:1.3.dfsg+really1.3.1-1+deb13u1 \
    && rm -rf /var/lib/apt/lists/* /root/.npm \
       /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v1.22.22 \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY packages ./packages
COPY scripts ./scripts
COPY assets ./assets
COPY LICENSE ./LICENSE
RUN node scripts/verify-bulletin-renderer-v13.mjs
USER 65532:65532
ENTRYPOINT ["node", "/opt/bulletin-renderer/scripts/measure-bulletin-layout.mjs"]
