import csv

area_codes = [
    "212",
    "213",
    "312",
    "415",
    "617",
    "702"
]

with open(
    "campaign_load_test_500.csv",
    "w",
    newline="",
    encoding="utf-8"
) as file:

    writer = csv.writer(file)
    writer.writerow(["phone", "display_name"])

    count = 0

    for area in area_codes:
        for number in range(100, 200):

            if count == 500:
                break

            count += 1

            writer.writerow([
                f"+1{area}555{number:04d}",
                f"LoadTest500 Customer {count:03d}"
            ])

        if count == 500:
            break

print(f"Generated {count} synthetic customers.")