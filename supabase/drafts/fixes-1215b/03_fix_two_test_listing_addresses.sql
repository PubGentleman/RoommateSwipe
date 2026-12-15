-- fixes-1215b 03 (DATA, two [TEST] listings only): the address autocomplete saved non-NYC places for
--   6857fdb9 "[TEST] Cozy private room in Crown Heights 2BR"  (Franklin Square NY 11010 -> 700 Franklin Ave, Brooklyn NY 11238)
--   55a31d0b "[TEST] Spacious private room in Park Slope"      (Baltimore MD 21225 -> 200 7th Ave, Brooklyn NY 11215)
-- Coordinates from the US Census geocoder; transit_info from utils/transitFit.transitInfoFromPoint (same as the wizard).
-- No other listing is touched. Rollback restores the exact previous values.
update public.listings set city = 'Brooklyn', state = 'NY', zip_code = '11238',
  coordinates = '{"lat": 40.674520830408, "lng": -73.95665516456}'::jsonb,
  transit_info = '{"stops":[{"name":"Park Pl","type":"subway","walkMinutes":1,"distanceMi":0.1,"lines":["S"]},{"name":"Franklin Av-Medgar Evers College","type":"subway","walkMinutes":7,"distanceMi":0.3,"lines":["2","3","4","5","S"]},{"name":"Eastern Pkwy-Brooklyn Museum","type":"subway","walkMinutes":11,"distanceMi":0.4,"lines":["2","3"]},{"name":"Franklin Av","type":"subway","walkMinutes":11,"distanceMi":0.4,"lines":["C","S"]},{"name":"Nostrand Av","type":"subway","walkMinutes":11,"distanceMi":0.5,"lines":["3"]},{"name":"Nostrand Av","type":"subway","walkMinutes":13,"distanceMi":0.5,"lines":["A","C"]}],"noTransitNearby":false,"source":"mta-gtfs","fetchedAt":"2026-12-15T19:17:17.503Z"}'::jsonb
 where id = '6857fdb9-1bbf-45ad-8c7c-debefc4a0bb5' and title like '[TEST]%';
update public.listings set city = 'Brooklyn', state = 'NY', zip_code = '11215',
  coordinates = '{"lat": 40.670926408099, "lng": -73.978304660845}'::jsonb,
  transit_info = '{"stops":[{"name":"7 Av","type":"subway","walkMinutes":8,"distanceMi":0.3,"lines":["F","G"]},{"name":"Grand Army Plaza","type":"subway","walkMinutes":12,"distanceMi":0.5,"lines":["2","3"]},{"name":"Union St","type":"subway","walkMinutes":13,"distanceMi":0.5,"lines":["R"]},{"name":"7 Av","type":"subway","walkMinutes":13,"distanceMi":0.5,"lines":["B","Q"]},{"name":"4 Av-9 St","type":"subway","walkMinutes":14,"distanceMi":0.6,"lines":["F","G","R"]},{"name":"Bergen St","type":"subway","walkMinutes":18,"distanceMi":0.7,"lines":["2","3"]}],"noTransitNearby":false,"source":"mta-gtfs","fetchedAt":"2026-12-15T19:17:17.509Z"}'::jsonb
 where id = '55a31d0b-93d9-4710-a609-42eb513b2ace' and title like '[TEST]%';
