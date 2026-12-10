#!/bin/sh
# Copy the website (../matix-tv) into the app. Run after you change the site.
rm -rf app/src/main/assets/www && mkdir -p app/src/main/assets/www
cp -r ../matix-tv/index.html ../matix-tv/manifest.webmanifest ../matix-tv/assets ../matix-tv/data app/src/main/assets/www/
