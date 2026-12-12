#!/bin/bash
cd /home/user/pranjal-os
start() { fuser -k 3000/tcp 2>/dev/null; pkill -f worker.ts; sleep 2; MOCK_CALL_SPEED=fast setsid nohup pnpm dev > /tmp/dev.log 2>&1 < /dev/null & for i in $(seq 1 60); do curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/login 2>/dev/null | grep -q 200 && break; sleep 2; done; }
pnpm db:fresh >/dev/null 2>&1
files=($(ls tests/e2e/*.spec.ts))
half=$(( ${#files[@]} / 2 ))
: > /tmp/e2e-full.log
start
PW_CHROME_PATH=/usr/bin/google-chrome E2E_BASE_URL=http://localhost:3000 npx playwright test "${files[@]:0:$half}" --output=/tmp/pw1 --reporter=line >> /tmp/e2e-full.log 2>&1
start
PW_CHROME_PATH=/usr/bin/google-chrome E2E_BASE_URL=http://localhost:3000 npx playwright test "${files[@]:$half}" --output=/tmp/pw2 --reporter=line >> /tmp/e2e-full.log 2>&1
echo DONE >> /tmp/e2e-full.log
