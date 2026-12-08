-- ============================================================================
-- Fitness Observatory — eight verified sources
--
-- Every citation below came back from Crossref's API against its DOI. None
-- of it was typed from memory, and that mattered: of eight candidates, two
-- DOIs resolved to papers other than the ones I had attached them to.
--
--   10.1519/JSC.0000000000002200  I had it as a training-frequency
--                                 meta-analysis. It is Schoenfeld 2017 on
--                                 low- versus high-load training.
--   10.1136/bjsports-2017-097608  I had it as a strength-training review.
--                                 It is Morton 2017 on protein supplementation.
--
-- Both are good sources and neither is the one I meant. Written from memory,
-- the library would now hold two citations pointing at the wrong papers —
-- which is the failure the library exists to prevent, committed by the hand
-- that built it.
--
-- WHAT IS VERIFIED, AND WHAT IS NOT
--
-- Verified: the identifier resolves, and the title, authors, year and
-- journal are the registrar's, not mine. That is what `verified_from` says
-- and all it says.
--
-- Not verified: `key_findings` holds the publisher's abstract where Crossref
-- returned one and otherwise says plainly that the findings are not
-- summarised. `population` and `limitations` are null throughout. They are
-- the two fields that decide whether a result transfers to a trained athlete
-- in a deficit, and filling them from memory would reintroduce exactly the
-- invention the DOI check just removed. They want a reader.
--
-- A row is citable the moment `verified_at` is set, which is correct: the
-- Coach may cite the paper. What it may say the paper found is bounded by
-- what is in these columns, and for five of the eight that is currently
-- "not summarised".
-- ============================================================================

insert into fitness.coach_evidence
  (kind, identifier_type, identifier, citation, title, authors, year, journal,
   key_findings, population, limitations, topics, verified_at, verified_from, notes)
values
  ('study', 'doi', '10.1080/02640414.2016.1210197', 'Schoenfeld Brad J., Ogborn Dan, Krieger James W. (2016). Dose-response relationship between weekly resistance training volume and increases in muscle mass: A systematic review and meta-analysis. Journal of Sports Sciences. https://doi.org/10.1080/02640414.2016.1210197', 'Dose-response relationship between weekly resistance training volume and increases in muscle mass: A systematic review and meta-analysis', 'Schoenfeld Brad J., Ogborn Dan, Krieger James W.', 2016, 'Journal of Sports Sciences', 'Not summarised. The registrar returned no abstract for this record, and nothing here has been read against the full text — the citation is verified, the findings are not.', null, null, array['resistance_training', 'hypertrophy']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('position_statement', 'doi', '10.1186/s12970-017-0177-8', 'Jäger Ralf, Kerksick Chad M., Campbell Bill I. et al. (2017). International Society of Sports Nutrition Position Stand: protein and exercise. Journal of the International Society of Sports Nutrition. https://doi.org/10.1186/s12970-017-0177-8', 'International Society of Sports Nutrition Position Stand: protein and exercise', 'Jäger Ralf, Kerksick Chad M., Campbell Bill I., Cribb Paul J., Wells Shawn D., Skwiat Tim M., Purpura Martin, Ziegenfuss Tim N., Ferrando Arny A., Arent Shawn M., Smith-Ryan Abbie E., Stout Jeffrey R., Arciero Paul J., Ormsbee Michael J., Taylor Lem W., Wilborn Colin D., Kalman Doug S., Kreider Richard B., Willoughby Darryn S., Hoffman Jay R., Krzykowski Jamie L., Antonio Jose', 2017, 'Journal of the International Society of Sports Nutrition', 'Not summarised. The registrar returned no abstract for this record, and nothing here has been read against the full text — the citation is verified, the findings are not.', null, null, array['energy_restriction', 'protein']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('study', 'doi', '10.1186/1550-2783-11-20', 'Helms Eric R, Aragon Alan A, Fitschen Peter J (2014). Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. Journal of the International Society of Sports Nutrition. https://doi.org/10.1186/1550-2783-11-20', 'Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation', 'Helms Eric R, Aragon Alan A, Fitschen Peter J', 2014, 'Journal of the International Society of Sports Nutrition', 'Not summarised. The registrar returned no abstract for this record, and nothing here has been read against the full text — the citation is verified, the findings are not.', null, null, array['energy_restriction', 'protein', 'hypertrophy']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('study', 'doi', '10.1080/17461391.2014.936325', 'Murphy Caoileann H., Hector Amy J., Phillips Stuart M. (2014). Considerations for protein intake in managing weight loss in athletes. European Journal of Sport Science. https://doi.org/10.1080/17461391.2014.936325', 'Considerations for protein intake in managing weight loss in athletes', 'Murphy Caoileann H., Hector Amy J., Phillips Stuart M.', 2014, 'European Journal of Sport Science', 'A large body of evidence now shows that higher protein intakes (2–3 times the protein Recommended Dietary Allowance (RDA) of 0.8 g/kg/d) during periods of energy restriction can enhance fat‐free mass (FFM) preservation, particularly when combined with exercise. The mechanisms underpinning the FFM‐sparing effect of higher protein diets remain to be fully elucidated but may relate to the maintenance of the anabolic sensitivity of skeletal muscle to protein ingestion. From a practical point of view, athletes aiming to reduce fat mass and preserve FFM shoul', null, null, array['energy_restriction', 'protein']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('study', 'doi', '10.1007/s40279-016-0486-0', 'Suchomel Timothy J., Nimphius Sophia, Stone Michael H. (2016). The Importance of Muscular Strength in Athletic Performance. Sports Medicine. https://doi.org/10.1007/s40279-016-0486-0', 'The Importance of Muscular Strength in Athletic Performance', 'Suchomel Timothy J., Nimphius Sophia, Stone Michael H.', 2016, 'Sports Medicine', 'Not summarised. The registrar returned no abstract for this record, and nothing here has been read against the full text — the citation is verified, the findings are not.', null, null, array['olympic_lifting', 'strength', 'motor_skill']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('position_statement', 'doi', '10.1123/ijspp.2017-0759', 'Kellmann Michael, Bertollo Maurizio, Bosquet Laurent et al. (2018). Recovery and Performance in Sport: Consensus Statement. International Journal of Sports Physiology and Performance. https://doi.org/10.1123/ijspp.2017-0759', 'Recovery and Performance in Sport: Consensus Statement', 'Kellmann Michael, Bertollo Maurizio, Bosquet Laurent, Brink Michel, Coutts Aaron J., Duffield Rob, Erlacher Daniel, Halson Shona L., Hecksteden Anne, Heidari Jahan, Kallus K. Wolfgang, Meeusen Romain, Mujika Iñigo, Robazza Claudio, Skorski Sabrina, Venter Ranel, Beckmann Jürgen', 2018, 'International Journal of Sports Physiology and Performance', 'Not summarised. The registrar returned no abstract for this record, and nothing here has been read against the full text — the citation is verified, the findings are not.', null, null, array['recovery', 'fatigue']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('study', 'doi', '10.1519/JSC.0000000000002200', 'Schoenfeld Brad J., Grgic Jozo, Ogborn Dan et al. (2017). Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis. Journal of Strength and Conditioning Research. https://doi.org/10.1519/JSC.0000000000002200', 'Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis', 'Schoenfeld Brad J., Grgic Jozo, Ogborn Dan, Krieger James W.', 2017, 'Journal of Strength and Conditioning Research', 'Schoenfeld, BJ, Grgic, J, Ogborn, D, and Krieger, JW. Strength and hypertrophy adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis. J Strength Cond Res 31(12): 3508–3523, 2017—The purpose of this article was to conduct a systematic review of the current body of literature and a meta-analysis to compare changes in strength and hypertrophy between low- vs. high-load resistance training protoc', null, null, array['resistance_training', 'hypertrophy', 'strength']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.'),
  ('study', 'doi', '10.1136/bjsports-2017-097608', 'Morton Robert W, Murphy Kevin T, McKellar Sean R et al. (2017). A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. British Journal of Sports Medicine. https://doi.org/10.1136/bjsports-2017-097608', 'A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults', 'Morton Robert W, Murphy Kevin T, McKellar Sean R, Schoenfeld Brad J, Henselmans Menno, Helms Eric, Aragon Alan A, Devries Michaela C, Banfield Laura, Krieger James W, Phillips Stuart M', 2017, 'British Journal of Sports Medicine', 'Objective We performed a systematic review, meta-analysis and meta-regression to determine if dietary protein supplementation augments resistance exercise training (RET)-induced gains in muscle mass and strength. Data sources A systematic search of Medline, Embase, CINAHL and SportDiscus.', null, null, array['protein', 'hypertrophy', 'strength']::text[], timestamptz '2026-12-08', 'Crossref REST API (api.crossref.org), 2026-12-08', 'Citation, title, authors, year and journal came from Crossref and were not retyped. Population and limitations are empty on purpose: they need a reader, and inventing them would defeat the point of verifying the citation.')
on conflict (identifier_type, identifier) do nothing;

-- ---------------------------------------------------------------------------
-- Verify.
--
-- 1. Eight sources, all citable, none claiming a population it has not read.
-- ---------------------------------------------------------------------------
select count(*)                                           as sources,
       count(*) filter (where verified_at is not null)    as citable,
       count(population)                                  as with_population,
       count(limitations)                                 as with_limitations
  from fitness.coach_evidence;

-- ---------------------------------------------------------------------------
-- 2. What each one is, and whether its findings have been summarised.
-- ---------------------------------------------------------------------------
select year,
       left(title, 68) as title,
       topics,
       case when key_findings like 'Not summarised%' then 'no' else 'yes' end as findings
  from fitness.coach_evidence
 order by year, title;
