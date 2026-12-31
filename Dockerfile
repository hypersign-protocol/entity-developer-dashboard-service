FROM node:20.19
WORKDIR /usr/src/app

RUN mkdir -p /geoipdb

RUN curl -o /geoipdb/GeoLite2-City.mmdb https://storage.googleapis.com/geolitecity/GeoLite2-City.mmdb

COPY ./package.json .
COPY ./tsconfig.json .
COPY ./yarn.lock .
COPY . .
# hid-hd-wallet is compiled during install, and the compile cache of its old webpack-cli fails on newer packages
ENV DISABLE_V8_COMPILE_CACHE=1
RUN yarn install --frozen-lockfile --network-timeout 600000 --network-concurrency 1 --cache-folder /tmp/yarn-cache \
    && yarn cache clean --cache-folder /tmp/yarn-cache \
    && rm -rf /tmp/yarn-cache
RUN yarn build
CMD ["yarn", "start:prod"]



