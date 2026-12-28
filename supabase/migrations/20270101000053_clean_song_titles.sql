-- Netwaye tit chante ak pwojè ki gen tirè ba: "On_Lòt_Mwen" → "On Lòt Mwen".
-- Menm règ ak displayTitle() nan kòd la: retire ekstansyon odyo ki rete (.mp3, .wav...),
-- chanje "_" an espas, retire espas an doub.
update public.songs
set title = btrim(regexp_replace(replace(regexp_replace(title, '\.(mp3|wav|m4a|flac|ogg|aac)\s*$', '', 'i'), '_', ' '), '\s+', ' ', 'g'))
where title ~ '_|\s{2,}|^\s|\s$' or title ~* '\.(mp3|wav|m4a|flac|ogg|aac)\s*$';

update public.releases
set title = btrim(regexp_replace(replace(regexp_replace(title, '\.(mp3|wav|m4a|flac|ogg|aac)\s*$', '', 'i'), '_', ' '), '\s+', ' ', 'g'))
where title ~ '_|\s{2,}|^\s|\s$' or title ~* '\.(mp3|wav|m4a|flac|ogg|aac)\s*$';
