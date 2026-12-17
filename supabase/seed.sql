-- SETU 112 — Normalized Supabase Seed Data (UUID PKs + FK relationships)
-- NOTE: All hospital names, locations, capacities and operational statuses below are
-- FICTIONAL MADURAI-AREA DEMONSTRATION DATA for hackathon simulation only.

insert into public.hospitals (id, name, code, trauma_level, lat, lng, address, operational_status, pm_rahat_covered, phone) values
  ('11111111-1111-4111-8111-111111111101', 'Madurai Rajaji Trauma Wing (Demo)', 'MDU-GRH', 'LEVEL_1', 9.9296, 78.1286, 'Panagal Road, Goripalayam, Madurai (Demo Data)', 'ACCEPTING', true, '+91-452-253-0001'),
  ('11111111-1111-4111-8111-111111111102', 'Meenakshi Mission Neuro & Trauma (Demo)', 'MDU-MMH', 'LEVEL_1', 9.9478, 78.1512, 'Lake Area, Mattuthavani Ring Rd, Madurai (Demo Data)', 'ACCEPTING', true, '+91-452-258-0002'),
  ('11111111-1111-4111-8111-111111111103', 'Velammal Trauma & Cardiac Hub (Demo)', 'MDU-VEL', 'LEVEL_2', 9.8935, 78.1462, 'Anuppanadi Ring Road, Madurai (Demo Data)', 'ACCEPTING', true, '+91-452-251-0003'),
  ('11111111-1111-4111-8111-111111111104', 'Vaigai Speciality Emergency Centre (Demo)', 'MDU-VAI', 'LEVEL_2', 9.9362, 78.1425, 'KK Nagar Main Rd, Madurai (Demo Data)', 'CRITICAL_LOAD', true, '+91-452-254-0004'),
  ('11111111-1111-4111-8111-111111111105', 'Thirumangalam Highway Trauma Unit (Demo)', 'MDU-THM', 'LEVEL_3', 9.8780, 78.0620, 'NH-44 Bypass, Thirumangalam, Madurai (Demo Data)', 'ACCEPTING', true, '+91-452-257-0005'),
  ('11111111-1111-4111-8111-111111111106', 'Arapalayam Metro Trauma Clinic (Demo)', 'MDU-ARP', 'LEVEL_3', 9.9265, 78.0972, 'Arapalayam Cross Rd, Madurai (Demo Data)', 'ACCEPTING', true, '+91-452-256-0006')
on conflict (code) do nothing;

insert into public.hospital_resources (
  hospital_id, icu_beds_total, icu_beds_avail, er_bays_total, er_bays_avail,
  ventilators_avail, ct_ready, ot_ready, trauma_surgeon_avail, er_physician_avail,
  neuro_on_duty, ortho_on_duty, oxygen_avail, blood_bank_status, blood_o_neg, blood_o_pos
) values
  ('11111111-1111-4111-8111-111111111101', 24, 5, 16, 4, 6, true, true, true, true, true, true, true, 'AVAILABLE', 8, 18),
  ('11111111-1111-4111-8111-111111111102', 20, 4, 14, 4, 5, true, true, true, true, true, true, true, 'AVAILABLE', 6, 15),
  ('11111111-1111-4111-8111-111111111103', 16, 5, 10, 4, 4, true, true, true, true, false, true, true, 'AVAILABLE', 4, 11),
  ('11111111-1111-4111-8111-111111111104', 12, 1, 8, 2, 2, true, true, true, true, true, true, true, 'AVAILABLE', 3, 8),
  ('11111111-1111-4111-8111-111111111105', 6, 2, 6, 3, 2, true, false, true, true, false, true, true, 'AVAILABLE', 2, 5),
  ('11111111-1111-4111-8111-111111111106', 6, 2, 5, 2, 1, false, false, false, true, false, true, true, 'LOW', 1, 4)
on conflict (hospital_id) do nothing;

insert into public.ambulances (
  id, call_sign, unit_type, operational_status, shift_status, lat, lng, base_lat, base_lng,
  station_name, driver_name, emt_name, phone, equipment_json, speed_kmph
) values
  ('22222222-2222-4222-8222-222222222101', 'SETU-ICU-101', 'TRAUMA_ICU', 'AVAILABLE', 'ON_DUTY', 9.9445, 78.1460, 9.9445, 78.1460, 'Mattuthavani Ring Rd Post, Madurai', 'Karthik Raja', 'Dr. Kavya Sundaram (EMT-P)', '+91-98421-10101', '["Ventilator","Defibrillator","Hydraulic Extrication","O2 Manifold","FAST Ultrasound"]', 58),
  ('22222222-2222-4222-8222-222222222102', 'SETU-ALS-102', 'ALS', 'AVAILABLE', 'ON_DUTY', 9.9230, 78.1180, 9.9230, 78.1180, 'Periyar / Goripalayam Hub, Madurai', 'Senthil Kumar', 'Arun Prakash (EMT-P)', '+91-98421-10102', '["Defibrillator","C-Spine Kit","IV Infusion Pump","O2 Cylinder","Suction"]', 52),
  ('22222222-2222-4222-8222-222222222103', 'SETU-BLS-103', 'BLS', 'AVAILABLE', 'ON_DUTY', 9.8890, 78.0780, 9.8890, 78.0780, 'Thirumangalam NH-44 Toll Post, Madurai', 'Muruganandam P', 'Divya Bharathi (EMT-B)', '+91-98421-10103', '["Trauma Dressing","Splints","AED","O2 Cylinder","Spine Board"]', 48),
  ('22222222-2222-4222-8222-222222222104', 'SETU-ALS-104', 'ALS', 'AVAILABLE', 'ON_DUTY', 9.9680, 78.0840, 9.9680, 78.0840, 'Samayanallur NH-44 North Post, Madurai', 'Vigneshwaran S', 'Nandhini R (EMT-P)', '+91-98421-10104', '["Defibrillator","C-Spine Kit","IV Crystalloids","O2 Manifold"]', 54),
  ('22222222-2222-4222-8222-222222222105', 'SETU-ICU-105', 'TRAUMA_ICU', 'AVAILABLE', 'ON_DUTY', 9.9110, 78.1490, 9.9110, 78.1490, 'Teppakulam / Ring Rd East Hub, Madurai', 'Balamurugan M', 'Dr. Praveen Kumar (EMT-P)', '+91-98421-10105', '["Ventilator","Defibrillator","Blood Cooler (O-)","FAST Ultrasound"]', 56)
on conflict (call_sign) do nothing;

insert into public.response_resources (id, call_sign, resource_type, status, lat, lng, station_name) values
  ('33333333-3333-4333-8333-333333333001', 'FIRE-EXT-01', 'FIRE_EXTRICATION', 'STANDBY', 9.9340, 78.1330, 'Tallakulam Fire & Extrication Station, Madurai'),
  ('33333333-3333-4333-8333-333333333002', 'TRAFFIC-GC-02', 'TRAFFIC_CORRIDOR', 'STANDBY', 9.9210, 78.1150, 'Periyar Traffic Green Corridor Escort, Madurai'),
  ('33333333-3333-4333-8333-333333333003', 'RESCUE-HVY-03', 'HEAVY_RESCUE', 'STANDBY', 9.8950, 78.0820, 'Kappalur NH-44 Heavy Rescue Unit, Madurai'),
  ('33333333-3333-4333-8333-333333333004', 'MED-SUP-04', 'MEDICAL_SUPPORT', 'STANDBY', 9.9390, 78.1410, 'KK Nagar Rapid Medical & Blood Courier, Madurai')
on conflict (call_sign) do nothing;
