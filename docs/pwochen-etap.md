# UpMizik: sa ki rete pou fè

Lis sa a sonje tout sa nou te di n ap fè men nou poko fini. Claude li l pou l ka raple w yo.
Lè yon bagay fini, li soti nan lis la. Dènye mizajou: 2026-12-21.

## 1. Pataj videyo TikTok (pwojè kounye a)

Plan konplè a: [tiktok-share-plan.md](tiktok-share-plan.md).

- [x] Faz 1: baz done (migrasyon 038).
- [x] Faz 2: imaj pataj, imaj pou rezo sosyal yo (OG), lyen kout `/s/…`.
- [x] Faz 3: worker videyo a (`upmizik-worker` nan Coolify).
- [x] Faz 4: bouton **Pataje** nan dashboard atis la (migrasyon 039).
  - [x] Teste sou telefòn: "Pataje videyo a" louvri TikTok ak videyo a (2026-12-21).
  - [x] Design videyo a: kouvèti a nan mitan, kat fen "Al koute mizik sa a sou www.upmizik.com" (migrasyon 041).
- [x] Faz 5: konte ekout ki soti nan chak lyen (TikTok, Instagram…), ak seksyon
      "Kote moun k ap koute w yo soti" nan estatistik dashboard la.
- [ ] Faz 6: bouton **"Voye l sou TikTok"**: videyo a ale nan bwat TikTok atis la.
  - [ ] **Ou menm:** kreye app la sou developers.tiktok.com (etap yo nan seksyon 11 plan an).
    - [x] Òganizasyon UpMizik ak app "UpMizik" (kalite "Autre") kreye, Music, deskripsyon, lyen kondisyon/konfidansyalite, Web.
    - [ ] **Rete:** verifye domèn upmizik.com. Ajoute record TXT TikTok la nan Hostinger
          (Type `TXT`, Name `@`, Content `tiktok-developers-site-verification=…`), peze Add Record,
          answit di Claude "tcheke TXT". Sou 2026-12-21, record la pa t ankò sou DNS Hostinger la.
    - [ ] Answit: Login Kit (redirect `https://www.upmizik.com/api/tiktok/callback`), Content Posting API,
          scopes `user.info.basic` + `video.upload`, Sandbox, kle yo nan Coolify.
  - [ ] **Ou menm:** mete `TIKTOK_CLIENT_KEY` ak `TIKTOK_CLIENT_SECRET` nan Coolify (sit la). Pa voye yo nan chat la.
  - [ ] Teste nan Sandbox, answit voye app la bay TikTok pou yo egzamine l (videyo demo).
  - "Direct Post" rete fèmen jiskaske w di wi.
- [ ] Faz 7: revizyon kòd, tcheke sekirite, rezime an kreyòl.

## 1b. Artist Contest (nouvo, objektif: 1 janvye 2027)

- [x] Règ yo chwazi (2026-12-21). Plan an: [artist-contest-plan.md](artist-contest-plan.md)
- [x] Etap 1 (baz done) ak etap 2 (kare nan dashboard la).
- [x] Etap 3 (paj piblik /artist-contest + bouton Sipòte + meni).
- [x] Etap 4 (admin: mak sou don yo + /admin/artist-contest).
- [x] Etap 5: revizyon kòd ak sekirite (migration 044).
- [ ] **1 janvye 2027:** tès an dirèk (kont atis tès antre, yon zanmi voye $5, admin valide, gade klasman an).

## 2. Lajan ak peman

- [ ] **MonCash API**: lè w gen kont biznis MonCash la. N ap kòmanse an "sandbox" (tès).
  - [ ] Ou menm: louvri kont sandbox MonCash (sandbox.moncashbutton.digicelgroup.com) pou jwenn Client ID tès la (pa voye kle yo nan chat).
  - [ ] Ou menm: papye biznis yo: non komèsyal + CIP (MCI), NIF + patant (DGI). Apre sa, kont MonCash Business live nan Digicel.
    - Non komèsyal "UpMizik" (MCI): peye, premye demann lan te rejte pou adrès la, korije pa imèl (desanm 2026). N ap tann validasyon MCI.
- [ ] **NatCash API**: mande Natcom yon kont machann NatCash ak aksè API (ak sandbox si genyen).
- [x] Poukisa yon chante ki gen 12 stream pa parèt nan lajan an (2026-12-21): "stream" ki sou paj chante a
      se yon kontè piblik (nenpòt moun, 5 segonn). Lajan an soti sèlman nan "stream peye" yo (30 s, moun konekte…).
- [x] Paj chante a: "ekout" = tout koute, "stream" = sèlman koute 30 s pa moun konekte (migrasyon 040).
      Top 10 ak nivo atis yo pa chanje.
- [x] Estatistik: tablo pa chante (ekout, stream, vizitè, mwens 30 s, ou menm, tan an tout, mwayèn).
- [x] Menm chif "ekout" toupatou (tout koute yo, kolòn songs.listen_count, migrasyon 047). Top 10 ak nivo yo toujou sèvi ak moun inik yo.
- [ ] Ankouraje moun koute yo konekte: pi fò koute yo soti nan vizitè ki pa konekte, e sa pa peye.

## 3. Imèl

- [ ] Mete yon sèvis imèl (Resend oswa Brevo) nan Supabase, answit relimen "Confirm email".

## 4. Lòt bagay nou te pale de yo

- [ ] Efase kont fanatik (koute) yo: bouton efase a la sèlman pou atis yo kounye a.
- [ ] Netwaye fichye kont ki efase yo nan Storage.
- [ ] Verifye notifikasyon push yo sou yon vre telefòn: ou poko janm konfime youn rive.
- [ ] Lyen Facebook ak X nan pye paj la, lè w kreye kont yo.
- [ ] Repo GitHub la **piblik** kounye a. Deside si w vle l prive. Si w chanje l, worker la ak sit la ap bezwen yon "deploy key" oswa "GitHub App" nan Coolify.
- [ ] Coolify montre "Update available": mete l ajou yon jou ki kalm (pa pandan yon gwo chanjman).
