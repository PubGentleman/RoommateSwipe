-- Draft 151 (Dec 7 2026): refresh stale group-to-listing matches on the events that change them.
-- Problem: match-groups-to-listings (v23..v25) only writes group_listing_matches when the score is >= 70. If the group's score
-- for that listing later drops below 70 (members join/leave, budget/train/commute edits, listing price/size/availability/
-- location changes), the stored row keeps the old score and keeps showing as a match.
-- Fix: a SQL copy of the v25 group -> listing score (same transit/budget/commute blend, same eligibility checks) that
-- re-scores EXISTING group_listing_matches rows only. It never inserts a match and never writes notifications.
--   * still a match (>= 70 and eligible)  -> match_score / score_breakdown updated, match_state = 'matched'
--   * no longer a match                  -> match_score updated when it can be computed, match_state = 'retired',
--                                           retired_reason says why; the row is kept (history), hidden from suggestions and
--                                           from hosts by a RESTRICTIVE select policy, except rows a host already unlocked.
--   * retired row that qualifies again   -> match_state = 'matched' again, no notification.
-- Event-driven: AFTER triggers on group_members, groups, profiles, renter_commute_prefs, listings and users re-score only the
-- existing match rows they can affect, and only when such rows exist. No cron, no pg_net, no edge-function calls, no cost.
-- The subway station list is the one bundled in match-groups-to-listings (constants/subwayGraph.ts, graph_version 1).

alter table public.group_listing_matches
  add column if not exists match_state text not null default 'matched',
  add column if not exists retired_at timestamptz,
  add column if not exists retired_reason text,
  add column if not exists score_refreshed_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'group_listing_matches_match_state_check') then
    alter table public.group_listing_matches add constraint group_listing_matches_match_state_check
      check (match_state in ('matched', 'retired'));
  end if;
end $$;

comment on column public.group_listing_matches.match_state is 'Draft 151: matched = current group->listing match (score >= 70 and eligible); retired = no longer a match, kept for history, hidden unless unlocked.';

-- ---------- station coordinates (constants/subwayGraph.ts) ----------
create or replace function private.glm_station_nodes()
returns table (idx integer, lat double precision, lng double precision)
language sql immutable parallel safe
set search_path = ''
as $$
  select v.idx, v.lat, v.lng from (values
(0,40.88925,-73.89858),
(1,40.88467,-73.90087),
(2,40.87886,-73.90483),
(3,40.87456,-73.90983),
(4,40.86944,-73.91528),
(5,40.86462,-73.91882),
(6,40.86053,-73.92554),
(7,40.85522,-73.92941),
(8,40.84951,-73.9336),
(9,40.83404,-73.94489),
(10,40.82655,-73.95036),
(11,40.82201,-73.95368),
(12,40.81558,-73.95837),
(13,40.80772,-73.96411),
(14,40.80397,-73.96685),
(15,40.79945,-73.96838),
(16,40.79392,-73.97232),
(17,40.78864,-73.97622),
(18,40.78393,-73.97992),
(19,40.77845,-73.98197),
(20,40.77344,-73.98221),
(21,40.76173,-73.98385),
(22,40.75037,-73.99106),
(23,40.74721,-73.99336),
(24,40.74408,-73.99566),
(25,40.74104,-73.99787),
(26,40.73342,-74.00291),
(27,40.72825,-74.00537),
(28,40.72285,-74.00628),
(29,40.71932,-74.00689),
(30,40.71548,-74.00927),
(31,40.71184,-74.01219),
(32,40.70751,-74.01378),
(33,40.70207,-74.01366),
(34,40.90313,-73.85062),
(35,40.89838,-73.85438),
(36,40.89319,-73.85747),
(37,40.88802,-73.86034),
(38,40.8839,-73.86263),
(39,40.87785,-73.86626),
(40,40.87136,-73.86716),
(41,40.86546,-73.86735),
(42,40.85719,-73.86762),
(43,40.84883,-73.86846),
(44,40.84189,-73.87349),
(45,40.84029,-73.88005),
(46,40.83729,-73.88773),
(47,40.82999,-73.89186),
(48,40.82407,-73.89306),
(49,40.82218,-73.89674),
(50,40.81958,-73.90177),
(51,40.81649,-73.90781),
(52,40.81611,-73.91776),
(53,40.81423,-73.94077),
(54,40.80775,-73.94549),
(55,40.8021,-73.94962),
(56,40.79908,-73.95182),
(57,40.70682,-74.0091),
(58,40.69747,-73.99309),
(59,40.69055,-73.98507),
(60,40.68825,-73.98049),
(61,40.68083,-73.9751),
(62,40.67524,-73.97105),
(63,40.67199,-73.96438),
(64,40.66788,-73.95068),
(65,40.66274,-73.95085),
(66,40.65665,-73.9502),
(67,40.65084,-73.94957),
(68,40.6451,-73.94896),
(69,40.63997,-73.94841),
(70,40.63284,-73.94764),
(71,40.66985,-73.95047),
(72,40.6694,-73.94216),
(73,40.6689,-73.93294),
(74,40.66472,-73.92261),
(75,40.66145,-73.91633),
(76,40.66255,-73.90895),
(77,40.66463,-73.8949),
(78,40.66545,-73.88939),
(79,40.66624,-73.88408),
(80,40.82388,-73.93647),
(81,40.82042,-73.93624),
(82,40.88604,-73.87875),
(83,40.87975,-73.88465),
(84,40.87341,-73.89006),
(85,40.86776,-73.89717),
(86,40.8628,-73.90103),
(87,40.85841,-73.90388),
(88,40.85345,-73.90768),
(89,40.84848,-73.91179),
(90,40.84443,-73.91469),
(91,40.84007,-73.91779),
(92,40.83554,-73.9214),
(93,40.81839,-73.92703),
(94,40.81322,-73.92985),
(95,40.70756,-74.01186),
(96,40.70482,-74.01407),
(97,40.8883,-73.83083),
(98,40.87866,-73.83859),
(99,40.86953,-73.84638),
(100,40.85898,-73.85536),
(101,40.85436,-73.8605),
(102,40.85246,-73.82812),
(103,40.84681,-73.83257),
(104,40.84386,-73.83632),
(105,40.83989,-73.84295),
(106,40.83649,-73.84704),
(107,40.83425,-73.85122),
(108,40.83323,-73.86082),
(109,40.83151,-73.86762),
(110,40.82952,-73.87452),
(111,40.82858,-73.87916),
(112,40.82652,-73.88628),
(113,40.82095,-73.89055),
(114,40.8161,-73.89643),
(115,40.81212,-73.9041),
(116,40.80872,-73.90766),
(117,40.80537,-73.91404),
(118,40.80757,-73.91924),
(119,40.81048,-73.92614),
(120,40.80414,-73.93759),
(121,40.79863,-73.94162),
(122,40.79502,-73.94425),
(123,40.7906,-73.94748),
(124,40.78567,-73.95107),
(125,40.77949,-73.95559),
(126,40.77362,-73.95987),
(127,40.76814,-73.96387),
(128,40.74608,-73.98208),
(129,40.74307,-73.98426),
(130,40.73986,-73.9866),
(131,40.73005,-73.99107),
(132,40.7223,-73.99714),
(133,40.7596,-73.83003),
(134,40.75462,-73.84562),
(135,40.75173,-73.85533),
(136,40.74986,-73.8627),
(137,40.74914,-73.86953),
(138,40.74841,-73.87661),
(139,40.74766,-73.8837),
(140,40.74632,-73.8964),
(141,40.74563,-73.90298),
(142,40.74415,-73.91255),
(143,40.74313,-73.91844),
(144,40.74378,-73.92402),
(145,40.74459,-73.931),
(146,40.74222,-73.94892),
(147,40.74263,-73.95358),
(148,40.75588,-74.00191),
(149,40.75199,-73.97736),
(150,40.86807,-73.9199),
(151,40.86549,-73.92727),
(152,40.85902,-73.93418),
(153,40.85169,-73.93797),
(154,40.84739,-73.9397),
(155,40.84064,-73.93985),
(156,40.83601,-73.93989),
(157,40.83052,-73.94151),
(158,40.81789,-73.94765),
(159,40.81111,-73.95234),
(160,40.80508,-73.95488),
(161,40.8006,-73.95816),
(162,40.79609,-73.96145),
(163,40.79164,-73.9647),
(164,40.78587,-73.96892),
(165,40.78143,-73.97214),
(166,40.77559,-73.97641),
(167,40.76827,-73.98183),
(168,40.76246,-73.98598),
(169,40.75229,-73.99339),
(170,40.74591,-73.99804),
(171,40.72623,-74.00374),
(172,40.72082,-74.00523),
(173,40.69934,-73.99053),
(174,40.68848,-73.985),
(175,40.68611,-73.97395),
(176,40.68326,-73.96584),
(177,40.68044,-73.95043),
(178,40.67992,-73.94086),
(179,40.67936,-73.93073),
(180,40.67882,-73.92079),
(181,40.67834,-73.91195),
(182,40.67454,-73.89655),
(183,40.67271,-73.89036),
(184,40.67413,-73.88075),
(185,40.67538,-73.87211),
(186,40.67704,-73.86505),
(187,40.67937,-73.85899),
(188,40.67984,-73.85147),
(189,40.68043,-73.84385),
(190,40.68171,-73.83768),
(191,40.68433,-73.83216),
(192,40.68595,-73.8258),
(193,40.7542,-73.94284),
(194,40.75914,-73.95326),
(195,40.76397,-73.97745),
(196,40.64629,-73.99432),
(197,40.64091,-73.9943),
(198,40.63626,-73.99479),
(199,40.63144,-73.99548),
(200,40.61959,-73.99886),
(201,40.6135,-74.00061),
(202,40.60795,-74.00174),
(203,40.60456,-73.99817),
(204,40.60187,-73.99373),
(205,40.5977,-73.98683),
(206,40.58884,-73.98377),
(207,40.87481,-73.87886),
(208,40.87324,-73.88714),
(209,40.86698,-73.89351),
(210,40.8613,-73.89775),
(211,40.85609,-73.90074),
(212,40.85041,-73.90523),
(213,40.8459,-73.91014),
(214,40.83931,-73.9134),
(215,40.83377,-73.91844),
(216,40.82795,-73.92574),
(217,40.83013,-73.93821),
(218,40.82478,-73.94422),
(219,40.76286,-73.98164),
(220,40.75866,-73.98133),
(221,40.75402,-73.98327),
(222,40.74288,-73.99282),
(223,40.73234,-74.0005),
(224,40.72561,-73.99543),
(225,40.71827,-73.99375),
(226,40.67705,-73.97237),
(227,40.66161,-73.96225),
(228,40.65529,-73.96149),
(229,40.65053,-73.96298),
(230,40.64403,-73.96449),
(231,40.64093,-73.96389),
(232,40.63508,-73.96279),
(233,40.62927,-73.96164),
(234,40.62504,-73.9608),
(235,40.61762,-73.9594),
(236,40.60867,-73.95773),
(237,40.5993,-73.95593),
(238,40.59525,-73.95516),
(239,40.5869,-73.95416),
(240,40.57762,-73.96138),
(241,40.57631,-73.9685),
(242,40.57613,-73.97594),
(243,40.57742,-73.98123),
(244,40.71265,-73.78382),
(245,40.71047,-73.7936),
(246,40.70756,-73.80333),
(247,40.70546,-73.81071),
(248,40.70918,-73.82057),
(249,40.71444,-73.83101),
(250,40.71833,-73.83732),
(251,40.75733,-73.97049),
(252,40.76017,-73.97522),
(253,40.7234,-73.98994),
(254,40.71372,-73.99017),
(255,40.7014,-73.98675),
(256,40.68615,-73.99086),
(257,40.6803,-73.99505),
(258,40.67358,-73.99596),
(259,40.66627,-73.98031),
(260,40.66036,-73.97949),
(261,40.65078,-73.97578),
(262,40.64404,-73.97968),
(263,40.63612,-73.97817),
(264,40.62976,-73.97697),
(265,40.62532,-73.97613),
(266,40.62077,-73.97526),
(267,40.61514,-73.9742),
(268,40.60894,-73.97302),
(269,40.60322,-73.97236),
(270,40.59606,-73.97336),
(271,40.58962,-73.97425),
(272,40.58101,-73.97457),
(273,40.70215,-73.80111),
(274,40.70049,-73.80797),
(275,40.70257,-73.81686),
(276,40.72169,-73.84452),
(277,40.72652,-73.85272),
(278,40.72985,-73.8616),
(279,40.73311,-73.86923),
(280,40.73701,-73.87722),
(281,40.74245,-73.88202),
(282,40.74675,-73.89137),
(283,40.74967,-73.89845),
(284,40.75288,-73.90601),
(285,40.75631,-73.91333),
(286,40.75688,-73.92074),
(287,40.75204,-73.92878),
(288,40.74897,-73.93724),
(289,40.74714,-73.94503),
(290,40.74406,-73.94972),
(291,40.73135,-73.95445),
(292,40.72463,-73.95128),
(293,40.70609,-73.95031),
(294,40.70038,-73.95023),
(295,40.69457,-73.94905),
(296,40.68963,-73.95352),
(297,40.68887,-73.96007),
(298,40.68809,-73.96684),
(299,40.68712,-73.97537),
(300,40.6721,-73.83592),
(301,40.66823,-73.83406),
(302,40.66048,-73.8303),
(303,40.60838,-73.81592),
(304,40.59093,-73.79692),
(305,40.59237,-73.78852),
(306,40.59294,-73.77601),
(307,40.5954,-73.76817),
(308,40.60007,-73.76135),
(309,40.60399,-73.7554),
(310,40.58803,-73.81364),
(311,40.58531,-73.82056),
(312,40.58321,-73.82756),
(313,40.5809,-73.83559),
(314,40.70049,-73.82829),
(315,40.69742,-73.83634),
(316,40.69518,-73.84433),
(317,40.69388,-73.85158),
(318,40.69244,-73.86001),
(319,40.69132,-73.86714),
(320,40.68994,-73.87255),
(321,40.68319,-73.87378),
(322,40.68141,-73.88004),
(323,40.67995,-73.88464),
(324,40.67802,-73.89169),
(325,40.67699,-73.89865),
(326,40.68289,-73.91046),
(327,40.68637,-73.91656),
(328,40.68963,-73.92227),
(329,40.69334,-73.92881),
(330,40.74034,-74.00213),
(331,40.7378,-73.99773),
(332,40.73285,-73.98612),
(333,40.73095,-73.98163),
(334,40.7173,-73.95687),
(335,40.71343,-73.95085),
(336,40.71457,-73.94405),
(337,40.71193,-73.94067),
(338,40.70774,-73.93985),
(339,40.70615,-73.93315),
(340,40.70661,-73.92291),
(341,40.70381,-73.91842),
(342,40.6956,-73.90408),
(343,40.68876,-73.90405),
(344,40.68283,-73.90525),
(345,40.6789,-73.90436),
(346,40.67535,-73.9031),
(347,40.66937,-73.90197),
(348,40.66378,-73.90151),
(349,40.65873,-73.89923),
(350,40.65057,-73.89948),
(351,40.64665,-73.90185),
(352,40.7114,-73.8896),
(353,40.70619,-73.89588),
(354,40.70442,-73.90308),
(355,40.70276,-73.90774),
(356,40.69962,-73.91199),
(357,40.69866,-73.91971),
(358,40.69786,-73.9274),
(359,40.69721,-73.93566),
(360,40.70026,-73.94113),
(361,40.70387,-73.94741),
(362,40.70687,-73.95343),
(363,40.70836,-73.95776),
(364,40.71846,-73.98778),
(365,40.72028,-73.99392),
(366,40.71315,-74.00377),
(367,40.71009,-74.00784),
(368,40.70648,-74.01106),
(369,40.63506,-74.01172),
(370,40.63139,-74.00535),
(371,40.62566,-73.99662),
(372,40.62067,-73.99041),
(373,40.61741,-73.98503),
(374,40.61181,-73.98185),
(375,40.60392,-73.98035),
(376,40.59747,-73.97914),
(377,40.59272,-73.97823),
(378,40.7688,-73.95842),
(379,40.77789,-73.95179),
(380,40.78432,-73.94715),
(381,40.77504,-73.91203),
(382,40.77026,-73.91784),
(383,40.76678,-73.92148),
(384,40.76182,-73.92551),
(385,40.7568,-73.92957),
(386,40.75288,-73.93276),
(387,40.75058,-73.9402),
(388,40.76327,-73.96711),
(389,40.76481,-73.97335),
(390,40.76466,-73.98066),
(391,40.7599,-73.98414),
(392,40.75575,-73.98758),
(393,40.74964,-73.98789),
(394,40.74549,-73.98869),
(395,40.7413,-73.98934),
(396,40.73507,-73.99042),
(397,40.73033,-73.99263),
(398,40.72433,-73.9977),
(399,40.7187,-74.00058),
(400,40.71328,-74.00698),
(401,40.7126,-74.00955),
(402,40.70722,-74.01334),
(403,40.70309,-74.01299),
(404,40.69324,-73.99064),
(405,40.69226,-73.98664),
(406,40.69064,-73.98182),
(407,40.68416,-73.97779),
(408,40.67732,-73.98311),
(409,40.67056,-73.98904),
(410,40.66541,-73.99287),
(411,40.6604,-73.99809),
(412,40.65514,-74.00355),
(413,40.64894,-74.01001),
(414,40.64507,-74.01403),
(415,40.64136,-74.01788),
(416,40.63497,-74.02338),
(417,40.62974,-74.02551),
(418,40.62269,-74.0284),
(419,40.61662,-74.03088),
(420,40.68099,-73.95634),
(421,40.67477,-73.95762),
(422,40.67051,-73.95869)
  ) as v(idx, lat, lng)
$$;

create or replace function private.glm_neighborhood_trains(p_neighborhood text)
returns text[]
language sql immutable parallel safe
set search_path = ''
as $$
  select coalesce((select v.trains from (values
    ('Astoria', '{N,W}'::text[]),
    ('Long Island City', '{7,E,M,G}'::text[]),
    ('Williamsburg', '{L,J,M,Z}'::text[]),
    ('Bushwick', '{L,J,M}'::text[]),
    ('Crown Heights', '{2,3,4,5}'::text[]),
    ('Flatbush', '{B,Q,2,5}'::text[]),
    ('Park Slope', '{F,G,R}'::text[]),
    ('Sunset Park', '{D,N,R}'::text[]),
    ('Bay Ridge', '{R}'::text[]),
    ('Flushing', '{7}'::text[]),
    ('Jamaica', '{E,J,Z}'::text[]),
    ('Forest Hills', '{E,F,M,R}'::text[]),
    ('Jackson Heights', '{7,E,F,M,R}'::text[]),
    ('Harlem', '{2,3,A,B,C,D}'::text[]),
    ('Washington Heights', '{A,1}'::text[]),
    ('Upper West Side', '{1,2,3,B,C}'::text[]),
    ('Upper East Side', '{4,5,6}'::text[]),
    ('Midtown', '{1,2,3,A,C,E,B,D,F,M,N,Q,R,W,4,5,6,7}'::text[]),
    ('Chelsea', '{1,C,E}'::text[]),
    ('Greenwich Village', '{A,C,E,B,D,F,M}'::text[]),
    ('East Village', '{L,4,5,6}'::text[]),
    ('Lower East Side', '{F,J,M,Z}'::text[]),
    ('Tribeca', '{1,2,3,A,C,E}'::text[]),
    ('Financial District', '{2,3,4,5,A,C,J,Z}'::text[])
  ) as v(name, trains) where v.name = p_neighborhood), '{}'::text[])
$$;

-- JS: Number(coordinates.lat ?? coordinates.latitude); finite and non-zero.
create or replace function private.glm_coord(p jsonb, p_keys text[])
returns double precision
language plpgsql immutable parallel safe
set search_path = ''
as $$
declare k text; v jsonb; n double precision;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return null; end if;
  foreach k in array p_keys loop
    v := p -> k;
    if v is not null and jsonb_typeof(v) <> 'null' then
      if jsonb_typeof(v) = 'number' then n := (v #>> '{}')::double precision;
      elsif jsonb_typeof(v) = 'string' then
        begin n := (v #>> '{}')::double precision; exception when others then return 'NaN'::double precision; end;
      elsif jsonb_typeof(v) = 'boolean' then n := case when (v #>> '{}')::boolean then 1 else 0 end;
      else return 'NaN'::double precision;
      end if;
      return n;
    end if;
  end loop;
  return null;
end $$;

create or replace function private.glm_haversine_miles(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision
language sql immutable parallel safe
set search_path = ''
as $$
  select 2 * 3958.8 * asin(least(1, sqrt(
    power(sin((lat2 - lat1) * pi() / 180 / 2), 2)
    + cos(lat1 * pi() / 180) * cos(lat2 * pi() / 180) * power(sin((lng2 - lng1) * pi() / 180 / 2), 2))))
$$;

-- utils/groupCommuteFit.ts stationsNear: stations within 0.4 mi, nearest first, max 6 (ties keep graph order, as a stable JS sort).
create or replace function private.glm_stations_near(p_lat double precision, p_lng double precision)
returns integer[]
language sql stable parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(s.idx order by s.m, s.idx), '{}'::integer[])
  from (
    select n.idx, private.glm_haversine_miles(p_lat, p_lng, n.lat, n.lng) as m
    from private.glm_station_nodes() n
  ) s
  where s.m <= 0.4
    and s.idx in (
      select s2.idx from (
        select n2.idx, private.glm_haversine_miles(p_lat, p_lng, n2.lat, n2.lng) as m
        from private.glm_station_nodes() n2
      ) s2
      where s2.m <= 0.4
      order by s2.m, s2.idx
      limit 6
    )
$$;
-- ---------- the v25 group -> listing evaluation for one pair ----------
create or replace function private.glm_evaluate(p_group_id uuid, p_listing_id uuid)
returns table (is_match boolean, score integer, breakdown jsonb, reason text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  g record;
  l record;
  v_members uuid[];
  v_n integer;
  v_complete integer;
  v_budget double precision;
  v_trains text[];
  v_nearby text[];
  v_transit integer;
  v_budget_score double precision;
  v_with_commute integer;
  v_lat double precision;
  v_lng double precision;
  v_has_point boolean;
  v_near integer[];
  v_served integer := 0;
  v_commute_active boolean := false;
  v_commute_score integer;
  v_score integer;
  v_reason text;
  a integer[];
begin
  select gr.id, coalesce(gr.is_archived, false) as archived, gr.type into g from public.groups gr where gr.id = p_group_id;
  select li.id, li.host_id, li.price, li.rooms_available, li.neighborhood, li.coordinates,
         (li.available is true and li.is_active is true and li.rooms_available > 0) as candidate
    into l from public.listings li where li.id = p_listing_id;
  if g.id is null then return query select false, null::integer, null::jsonb, 'group_deleted'::text; return; end if;
  if l.id is null then return query select false, null::integer, null::jsonb, 'listing_deleted'::text; return; end if;

  -- active members, not deleted, not restricted (same as v25)
  select coalesce(array_agg(gm.user_id), '{}'::uuid[]) into v_members
    from public.group_members gm
    join public.users u on u.id = gm.user_id
   where gm.group_id = p_group_id
     and coalesce(gm.status, 'active') = 'active'
     and coalesce(u.is_deleted, false) = false
     and coalesce(u.account_restricted, false) = false;
  v_n := coalesce(array_length(v_members, 1), 0);

  select count(*) into v_complete from public.profiles p where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  select coalesce(sum(coalesce(p.budget_per_person_max, 0)), 0) into v_budget
    from public.profiles p where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  select coalesce(array_agg(distinct t), '{}'::text[]) into v_trains
    from public.profiles p cross join lateral unnest(coalesce(p.preferred_trains, '{}'::text[])) t
   where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  v_with_commute := (select count(*) from public.renter_commute_prefs r
                      where r.user_id = any (v_members) and coalesce(cardinality(r.area_stations), 0) > 0);

  v_nearby := private.glm_neighborhood_trains(l.neighborhood);
  if coalesce(array_length(v_trains, 1), 0) > 0 then
    v_transit := round((select count(*) from unnest(v_trains) t where t = any (v_nearby))::numeric / array_length(v_trains, 1) * 100)::integer;
  else
    v_transit := 60;
  end if;

  if v_budget > 0 then
    if l.price is null or l.price = 0 then
      v_budget_score := 100; -- JS: x / 0 = Infinity -> min(100, Infinity)
    else
      v_budget_score := least(100, round((v_budget / l.price * 80)::numeric));
    end if;
  else
    v_budget_score := 0;
  end if;

  v_lat := private.glm_coord(l.coordinates, array['lat', 'latitude']);
  v_lng := private.glm_coord(l.coordinates, array['lng', 'longitude']);
  v_has_point := v_lat is not null and v_lng is not null and v_lat = v_lat and v_lng = v_lng
                 and v_lat <> 'Infinity'::double precision and v_lat <> '-Infinity'::double precision
                 and v_lng <> 'Infinity'::double precision and v_lng <> '-Infinity'::double precision
                 and v_lat <> 0 and v_lng <> 0;

  if v_with_commute >= 2 and v_has_point then
    v_commute_active := true;
    v_near := private.glm_stations_near(v_lat, v_lng);
    select count(*) into v_served
      from public.renter_commute_prefs r
     where r.user_id = any (v_members) and coalesce(cardinality(r.area_stations), 0) > 0
       and r.area_stations::integer[] && v_near;
    v_commute_score := round(v_served::numeric / v_with_commute * 100)::integer;
    v_score := round((v_transit * 0.30 + v_budget_score * 0.45 + v_commute_score * 0.25)::numeric)::integer;
    breakdown := jsonb_build_object('transitScore', v_transit, 'budgetScore', v_budget_score, 'commuteScore', v_commute_score,
                                    'worksForEveryone', v_served = v_with_commute, 'membersWithCommute', v_with_commute);
  else
    v_score := round((v_transit * 0.45 + v_budget_score * 0.55)::numeric)::integer;
    breakdown := jsonb_build_object('transitScore', v_transit, 'budgetScore', v_budget_score);
  end if;

  -- eligibility, in the order v25 checks it
  if g.archived then v_reason := 'group_archived';
  elsif g.type = 'listing_inquiry' then v_reason := 'inquiry_group';
  elsif v_n < 2 then v_reason := 'group_too_small';
  elsif v_complete < ceil(v_n / 2.0) then v_reason := 'apartment_prefs_incomplete';
  elsif not coalesce(l.candidate, false) then v_reason := 'listing_unavailable';
  elsif l.host_id = any (v_members) then v_reason := 'host_is_member';
  elsif l.price > v_budget * 1.1 then v_reason := 'over_budget';
  elsif v_n < l.rooms_available - 1 or v_n > l.rooms_available then v_reason := 'size_mismatch';
  elsif v_score < 70 then v_reason := 'below_threshold';
  elsif exists (select 1 from public.users h where h.id = l.host_id and h.account_restricted is true) then v_reason := 'host_restricted';
  end if;

  -- score is only meaningful if the group could be scored at all; still return it (it is the current computed value)
  is_match := v_reason is null;
  score := v_score;
  reason := v_reason;
  return next;
end $$;

-- ---------- refresh EXISTING match rows (never inserts, never notifies) ----------
create or replace function private.refresh_group_listing_matches(p_group_ids uuid[] default null, p_listing_ids uuid[] default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  e record;
  v_changed integer := 0;
begin
  for r in
    select m.id, m.group_id, m.listing_id, m.match_score, m.score_breakdown, m.match_state, m.retired_reason, m.retired_at
      from public.group_listing_matches m
     where (p_group_ids is null or m.group_id = any (p_group_ids))
       and (p_listing_ids is null or m.listing_id = any (p_listing_ids))
     order by m.id
     for update
  loop
    select * into e from private.glm_evaluate(r.group_id, r.listing_id);
    if e.is_match then
      if r.match_state <> 'matched'
         or (e.score is not null and r.match_score is distinct from e.score)
         or (e.breakdown is not null and r.score_breakdown is distinct from e.breakdown) then
        update public.group_listing_matches
           set match_score = coalesce(e.score, match_score),
               score_breakdown = coalesce(e.breakdown, score_breakdown),
               match_state = 'matched',
               retired_at = null,
               retired_reason = null,
               score_refreshed_at = now()
         where id = r.id;
        v_changed := v_changed + 1;
      end if;
    else
      if r.match_state <> 'retired'
         or r.retired_reason is distinct from e.reason
         or (e.score is not null and r.match_score is distinct from e.score)
         or (e.breakdown is not null and r.score_breakdown is distinct from e.breakdown) then
        update public.group_listing_matches
           set match_score = coalesce(e.score, match_score),
               score_breakdown = coalesce(e.breakdown, score_breakdown),
               match_state = 'retired',
               retired_at = case when r.match_state = 'retired' then retired_at else now() end,
               retired_reason = e.reason,
               score_refreshed_at = now()
         where id = r.id;
        v_changed := v_changed + 1;
      end if;
    end if;
  end loop;
  return v_changed;
end $$;

revoke all on function private.glm_station_nodes() from public, anon, authenticated;
revoke all on function private.glm_neighborhood_trains(text) from public, anon, authenticated;
revoke all on function private.glm_coord(jsonb, text[]) from public, anon, authenticated;
revoke all on function private.glm_haversine_miles(double precision, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function private.glm_stations_near(double precision, double precision) from public, anon, authenticated;
revoke all on function private.glm_evaluate(uuid, uuid) from public, anon, authenticated;
revoke all on function private.refresh_group_listing_matches(uuid[], uuid[]) from public, anon, authenticated;

-- ---------- event triggers ----------
-- Each trigger is cheap when there are no stored matches (one EXISTS on a tiny table) and never blocks the user's write:
-- a failure inside the refresh is swallowed (warning only).
create or replace function private.glm_refresh_safe(p_group_ids uuid[], p_listing_ids uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_group_ids is not null and cardinality(p_group_ids) = 0 then return; end if;
  if p_listing_ids is not null and cardinality(p_listing_ids) = 0 then return; end if;
  if not exists (
    select 1 from public.group_listing_matches m
     where (p_group_ids is null or m.group_id = any (p_group_ids))
       and (p_listing_ids is null or m.listing_id = any (p_listing_ids))
  ) then
    return;
  end if;
  begin
    perform private.refresh_group_listing_matches(p_group_ids, p_listing_ids);
  exception when others then
    perform set_config('glm.last_error', sqlstate || ' ' || sqlerrm, true);
    raise warning 'group_listing_matches refresh skipped: %', sqlerrm;
  end;
end $$;
revoke all on function private.glm_refresh_safe(uuid[], uuid[]) from public, anon, authenticated;

-- group membership: join, leave, pending -> active, removal
create or replace function private.glm_trg_group_members()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_groups uuid[];
begin
  if tg_op = 'INSERT' then
    v_groups := array[new.group_id];
  elsif tg_op = 'DELETE' then
    v_groups := array[old.group_id];
  else
    if new.status is not distinct from old.status and new.user_id = old.user_id and new.group_id = old.group_id then
      return null;
    end if;
    select array_agg(distinct x) into v_groups from unnest(array[old.group_id, new.group_id]) x where x is not null;
  end if;
  perform private.glm_refresh_safe(v_groups, null);
  return null;
end $$;

-- groups: archived / type (inquiry) changes
create or replace function private.glm_trg_groups()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.glm_refresh_safe(array[new.id], null);
  return null;
end $$;

-- member apartment prefs: budget per person, preferred trains, prefs completed
create or replace function private.glm_trg_profiles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_groups uuid[];
begin
  if new.budget_per_person_max is not distinct from old.budget_per_person_max
     and new.preferred_trains is not distinct from old.preferred_trains
     and new.apartment_prefs_complete is not distinct from old.apartment_prefs_complete then
    return null;
  end if;
  select array_agg(distinct gm.group_id) into v_groups from public.group_members gm where gm.user_id = new.user_id;
  perform private.glm_refresh_safe(coalesce(v_groups, '{}'::uuid[]), null);
  return null;
end $$;

-- member commute area
create or replace function private.glm_trg_commute_prefs()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_groups uuid[];
begin
  if tg_op = 'UPDATE' and new.area_stations is not distinct from old.area_stations then
    return null;
  end if;
  v_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;
  select array_agg(distinct gm.group_id) into v_groups from public.group_members gm where gm.user_id = v_user;
  perform private.glm_refresh_safe(coalesce(v_groups, '{}'::uuid[]), null);
  return null;
end $$;

-- listing: price, rooms, availability, neighborhood (transit), coordinates (commute), host
create or replace function private.glm_trg_listings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.price is not distinct from old.price
     and new.rooms_available is not distinct from old.rooms_available
     and new.available is not distinct from old.available
     and new.is_active is not distinct from old.is_active
     and new.neighborhood is not distinct from old.neighborhood
     and new.coordinates is not distinct from old.coordinates
     and new.host_id is not distinct from old.host_id then
    return null;
  end if;
  perform private.glm_refresh_safe(null, array[new.id]);
  return null;
end $$;

-- users: deleted or restricted (member or host)
create or replace function private.glm_trg_users()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_groups uuid[]; v_listings uuid[];
begin
  if new.is_deleted is not distinct from old.is_deleted
     and new.account_restricted is not distinct from old.account_restricted then
    return null;
  end if;
  select array_agg(distinct gm.group_id) into v_groups from public.group_members gm where gm.user_id = new.user_id;
  select array_agg(distinct li.id) into v_listings from public.listings li where li.host_id = new.user_id;
  if v_groups is not null then perform private.glm_refresh_safe(v_groups, null); end if;
  if v_listings is not null then perform private.glm_refresh_safe(null, v_listings); end if;
  return null;
end $$;

revoke all on function private.glm_trg_group_members() from public, anon, authenticated;
revoke all on function private.glm_trg_groups() from public, anon, authenticated;
revoke all on function private.glm_trg_profiles() from public, anon, authenticated;
revoke all on function private.glm_trg_commute_prefs() from public, anon, authenticated;
revoke all on function private.glm_trg_listings() from public, anon, authenticated;
revoke all on function private.glm_trg_users() from public, anon, authenticated;

drop trigger if exists glm_refresh_on_group_members on public.group_members;
create trigger glm_refresh_on_group_members after insert or update or delete on public.group_members
  for each row execute function private.glm_trg_group_members();

drop trigger if exists glm_refresh_on_groups on public.groups;
create trigger glm_refresh_on_groups after update of is_archived, type on public.groups
  for each row execute function private.glm_trg_groups();

drop trigger if exists glm_refresh_on_profiles on public.profiles;
create trigger glm_refresh_on_profiles after update of budget_per_person_max, preferred_trains, apartment_prefs_complete on public.profiles
  for each row execute function private.glm_trg_profiles();

drop trigger if exists glm_refresh_on_commute_prefs on public.renter_commute_prefs;
create trigger glm_refresh_on_commute_prefs after insert or update or delete on public.renter_commute_prefs
  for each row execute function private.glm_trg_commute_prefs();

drop trigger if exists glm_refresh_on_listings on public.listings;
create trigger glm_refresh_on_listings after update of rent, bedrooms, host_lives_in, existing_roommates_count, is_active, is_paused, is_rented, neighborhood, coordinates, host_id on public.listings
  for each row execute function private.glm_trg_listings();

drop trigger if exists glm_refresh_on_users on public.users;
create trigger glm_refresh_on_users after update of is_deleted, account_restricted on public.users
  for each row execute function private.glm_trg_users();

-- ---------- hide retired matches (kept in the table) ----------
-- RESTRICTIVE: ANDed with the existing member/host SELECT policies. Rows a host already unlocked stay visible.
drop policy if exists "Retired group matches are hidden" on public.group_listing_matches;
create policy "Retired group matches are hidden" on public.group_listing_matches
  as restrictive for select to authenticated, anon
  using (match_state = 'matched' or unlock_status = 'unlocked');

-- ---------- service-role entry point for match-groups-to-listings (edge) ----------
-- The edge function calls this after its own pass so rows it skipped (score < 70, over budget, size, unavailable...) are
-- re-scored/retired too. Scope: one group, one listing, or both. Refuses an unscoped call.
create or replace function public.refresh_group_listing_matches(p_group_id uuid default null, p_listing_id uuid default null)
returns integer
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_group_id is null and p_listing_id is null then
    raise exception 'group_id or listing_id is required' using errcode = '22023';
  end if;
  return private.refresh_group_listing_matches(
    case when p_group_id is null then null else array[p_group_id] end,
    case when p_listing_id is null then null else array[p_listing_id] end);
end $$;
revoke all on function public.refresh_group_listing_matches(uuid, uuid) from public, anon, authenticated;
grant execute on function public.refresh_group_listing_matches(uuid, uuid) to service_role;
