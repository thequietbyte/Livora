"""Checks of the property-site parsers. Run: python3 scripts/test_listings.py"""

import copy
import unittest

import fetch_be_listings as be
import fetch_ro as ro


def barometer(rows: list[str]) -> str:
    return "level,nis,name_nl,type,rent_priced_ads,asking_rent_p25,median_asking_rent,asking_rent_p75\n" + "\n".join(rows)


class Belgium(unittest.TestCase):
    def test_parse_keeps_flats_and_houses_with_a_rent(self):
        rows = [f"commune,{i},X,apartments,30,800,900,1000" for i in range(60)]
        rows += ["commune,1,X,houses,25,,1300,", "commune,2,X,houses,,,,", "commune,3,X,all,99,1,999,2",
                 "province,10000,P,apartments,900,900,1000,1100"]
        out = be.parse(barometer(rows))
        self.assertEqual(out["0"], {"flat": {"rent": 900, "range": [800, 1000], "ads": 30}})
        self.assertEqual(out["1"]["house"], {"rent": 1300, "ads": 25})
        self.assertNotIn("house", out["2"])
        self.assertEqual(len(out), 60)

    def test_parse_refuses_a_nearly_empty_file(self):
        with self.assertRaises(ValueError):
            be.parse(barometer(["commune,1,X,apartments,30,800,900,1000"]))

    def test_apply_raises_the_others_and_can_run_twice(self):
        def city(nis, rent, **more):
            return {"nis": nis, "rent": rent, "official": rent, **more}
        data = {"regions": [
            {"id": "antwerp", "cities": [city("1", 800), city("2", 700), city("5", 900, estimated="rooms")]},
            {"id": "brussels", "cities": [city("3", 1000)]}, {"id": "namur", "cities": [city("4", 700)]}]}
        asking = {"rents": {"1": {"flat": {"rent": 1000}, "house": {"rent": 1500}}, "3": {"flat": {"rent": 1300}},
                            "4": {"flat": {"rent": 770}}, "5": {"flat": {"rent": 1150}}}}
        be.apply(data, asking)
        first, second = data["regions"][0]["cities"][:2]
        self.assertEqual((first["rent"], first["source"], first["official"]), (1000, "listings", 800))
        self.assertEqual(first["types"]["house"], {"rent": 1500, "source": "listings"})
        self.assertEqual((second["rent"], second["estimated"]), (880, "asking"))
        self.assertEqual(second["types"]["any"]["rent"], 700)
        once = copy.deepcopy(data)
        be.apply(data, asking)
        self.assertEqual(data, once)


class Romania(unittest.TestCase):
    def test_parse_report(self):
        head = ("# note\ntabel,tranzactie,oras,zona,apartamente,pret_median_eur,eur_mp_median,evolutie_eur_mp_pct,"
                "evolutie_zile,evolutie_comparabila\n")
        rows = [f"orase,inchiriere,Oras {i},,500,400,8.0,,," for i in range(20)]
        rows += ["orase,vanzare,Oras 1,,500,90000,1800,,,", "zone,inchiriere,Oras 1,Centru,500,,9.0,,,",
                 "orase,inchiriere,Mic,,20,300,6,,,", "orase,inchiriere,Voluntari,,1780,850,12.64,,,",
                 "orase,inchiriere,Chiajna,,408,370,7,,,"]
        out = ro.parse_report(head + "\n".join(rows))
        self.assertEqual(out["Oras 1"], [400, 500])
        self.assertIn("Chiajna (Militari Residence)", out)
        self.assertNotIn("Mic", out)
        self.assertNotIn("Voluntari", out)


if __name__ == "__main__":
    unittest.main()
