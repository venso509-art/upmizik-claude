-- Non kado mizik yo vin pi pwòp e pi fyè (san "Lakou" / "Lakay").
-- Se sèlman non ki parèt la ki chanje: id, pri ak kredi rete menm jan.
update public.live_gift_types g set name = v.name
from (values
  ('m_mikwo_lakou',   'Vwa Ayiti'),
  ('m_radyo_lakay',   'Ond Kreyòl'),
  ('m_kask_dj',       'Kask Mèt Son'),
  ('m_bal_lakou',     'Gala Kreyòl'),
  ('m_vyolon_lakay',  'Vyolon Ayiti'),
  ('m_kon_lanbi',     'Lanbi Libète'),
  ('m_pyano_wa',      'Pyano Rwayal'),
  ('m_tab_miksaj',    'Konsòl Estidyo'),
  ('m_mikwo_estidyo', 'Mikwo Zetwal'),
  ('m_sono_bal',      'Sono Gran Sèn'),
  ('m_cha_kanaval',   'Cha Gran Kanaval')
) as v(id, name)
where g.id = v.id;
