update public.schools
set landing_featured = true,
    landing_logo_source = 'code',
    landing_logo_path = '/institution-logos/uniuyo-crest.png',
    landing_logo_alt = 'University of Uyo crest'
where short_name = 'UNIUYO';
