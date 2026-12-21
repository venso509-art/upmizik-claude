# Artist Contest: plan (pwopozisyon, poko kode)

Objektif: chak atis mennen fanatik li yo sou UpMizik pou yo sipòte l pandan yon mwa.

## Règ yo (Venso chwazi yo, 2026-12-21)

- **Non:** "Artist Contest".
- **Dire:** 1 mwa kalandriye (1ye → dènye jou, lè Ayiti). Li rekòmanse chak mwa.
- **Premye konkou a:** 1 janvye 2027.
- **Kiyès:** tout atis ki gen kont apwouve. Antre a **gratis**, epi l ka fèt **nenpòt ki lè** nan mwa a.
- **Chante:** 1 chante pa mwa, swa yon chante atis la deja genyen, swa yon chante li upload. **Pa menm chante ak mwa pase a**; li ka tounen avè l pita.
- **Lajan ki konte:** sèlman **don fanatik yo fè ak bouton konkou a** ("Sipòte X nan Artist Contest la").
  - Peman an fèt pa MonCash/NatCash ak prèv; admin nan valide l, menm jan ak don yo kounye a.
  - Minimum $5 pa don (menm règ ak don yo jodi a). Pa gen limit maksimòm pou fanatik yo.
  - **Kont atis la menm pa ka voye don pou tèt li.**
- **Rekonpans (total don konkou valide nan mwa a):**

| Total | Atis la resevwa |
|---|---|
| $5 – $49.99 | 85 % (15 % pou UpMizik), jan sa ye nòmalman |
| $50 – $99.99 | 85 % + **2 jou Boost** sou chante konkou a |
| $100 + | **90 %** sou tout lajan konkou mwa a (UpMizik pran 10 % sèlman: li remèt 5 %) + **7 jou Boost** |

- **Boost la** aplike sou chante konkou a otomatikman, lè mwa a fèmen (kòmansman mwa apre a).
- **Klasman piblik:** paj konkou a montre atis yo dapre total yo ranmase, ak yon ba ki montre kote yo ye parapò ak $50 ak $100.

## Desizyon final yo

1. Chante a fèmen pou tout mwa a (sof si atis la efase oswa achive l: lè sa a li ka chwazi yon lòt).
2. **Mwa a fini poukont li**: pa gen don konkou ankò, chante yo retounen nòmal. Rezilta yo kalkile otomatikman
   (chak èdtan) kou pa gen don konkou "pending" ankò, oswa 7 jou apre fen mwa a.
3. Bonis 5 % la (85 % → 90 %) ale otomatikman nan balans atis la ("contest_bonus" nan liv kont lan).
4. Klasman an montre total yo sèlman. Lis non sipòtè yo: pita.
5. Premye konkou a: `settings.contest_start_month` = 2027-01-01. Anvan sa, atis yo wè yon kont-a-rebou.

## Kote l ap parèt sou sit la

- **/artist-contest:** paj piblik la. Li eksplike konkou a, montre klasman mwa a ak bouton "Sipòte".
- **Paj chante a ak paj atis la:** yon ti bann "Nan Artist Contest la", ak bouton "Sipòte".
- **Dashboard atis la:** yon kare "Artist Contest" (antre, chwazi chante, ba ki montre kote l ye: $X / $50 / $100, lyen pou l pataje).
- **Admin:** don konkou yo (valide/rejte) nan menm plas ak don yo; rezilta chak mwa (mwa yo fèmen poukont yo; admin ka fòse l si l bezwen).

## Etap travay yo (chak etap: Venso di OK anvan)

1. ✅ Baz done (migration 042 + 043, tès yo pase): tab `artist_contest_entries` (mwa, atis, chante), don yo konnen pou ki antre yo ye, règ "pa menm chante 2 mwa swit", règ "atis la pa ka sipòte tèt li", fonksyon klasman piblik la, fonksyon "fèmen mwa a" (bonis 5 % + Boost). Tès SQL.
2. ✅ Dashboard atis: antre + chwazi chante + pwogrè.
3. ✅ Paj piblik /artist-contest + bouton Sipòte (sèvi ak fenèt don ki deja la a).
4. ✅ Admin: valide don konkou yo, fèmen mwa a, wè rezilta yo.
5. ✅ Revizyon kòd + sekirite (migration 044: pa chanje chante apre don, chante nan achiv san bouton Sipòte). Rete: tès an dirèk 1 janvye 2027.
