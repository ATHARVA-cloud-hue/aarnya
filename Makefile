# Aarnya -- convenience targets.
#
# Windows does not ship `make`. Every target below is one or two plain
# commands, and README.md lists them so the project can be built without it.
#
#   make setup     install Python and Node dependencies
#   make pipeline  rebuild the processed data from the source shapefile
#   make dev       run the API and the web app together
#   make test      pytest, Playwright, typecheck and layout checks
#   make build     production build, then verify it runs offline

PY ?= python
SOURCE ?= $(HOME)/OneDrive/Documents/Climate Change

.PHONY: help setup pipeline model api dev test test-py test-e2e typecheck layout build offline clean

help:
	@echo "setup     install dependencies"
	@echo "pipeline  rebuild processed data (ingest + driver model + connectivity)"
	@echo "dev       run API (8000) and web app (5173)"
	@echo "test      full verification: pytest, typecheck, Playwright, layout"
	@echo "build     production build + offline verification"

setup:
	$(PY) -m pip install -r requirements.txt
	cd web && npm install
	cd web && npx playwright install chromium

# Rebuilds cells.geojson, meta.json, reference.json, forecast.json,
# corridors.json and the SQLite source tables. Operator tables are preserved
# unless --reset is passed.
pipeline:
	$(PY) -m pipeline.ingest --source "$(SOURCE)" --validate

# The driver model alone. The ingest runs it too; this is for re-fitting
# without re-reading the shapefile.
model:
	$(PY) -m pipeline.model
	$(PY) -m pipeline.corridors

api:
	$(PY) -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --reload

dev:
	@echo "Start the API in one shell:  make api"
	@echo "Then the web app here:"
	cd web && npm run dev

test: test-py typecheck test-e2e layout

test-py:
	$(PY) -m pytest tests -q

typecheck:
	cd web && npm run typecheck

test-e2e:
	cd web && npx playwright test

layout:
	cd web && for r in /command /register /alerts /habitat /forecast /cameras \
		/reports /corridors /timeline /method /admin; do \
		node scripts/check-layout.mjs --route $$r || exit 1; \
	done

build:
	cd web && npm run build
	$(MAKE) offline

# Serves dist/ with every external host blocked and checks all eleven routes
# still render their data layers.
offline:
	cd web && node scripts/offline-check.mjs dist

clean:
	rm -rf web/dist web/test-results web/playwright-report
