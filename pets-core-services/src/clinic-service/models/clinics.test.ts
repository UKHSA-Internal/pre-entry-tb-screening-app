import { GetCommand, PutCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { mockClient } from "aws-sdk-client-mock";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import awsClients from "../../shared/clients/aws";
import { CountryCode } from "../../shared/country";
import { logger } from "../../shared/logger";
import { Clinic, NewClinic } from "./clinics";

const clinicsDetails: NewClinic[] = [
  {
    clinicId: "clinic-id-01",
    name: "5tar-Clinic",
    city: "Town-of-ALA",
    country: CountryCode.ALA,
    startDate: "2025-01-01",
    endDate: null,
    createdBy: "test-clinic-creator@epost.this",
  },
  {
    clinicId: "clinic-id-02",
    name: "Town's Clinic",
    city: "Town One",
    country: CountryCode.KOR,
    startDate: "2025-01-02",
    endDate: "2030-01-25",
    createdBy: "info@eclinic.eu",
  },
  {
    clinicId: "clinic-id-03",
    name: "Town's Clinic",
    city: "Town two",
    country: CountryCode.KOR,
    startDate: "2025-01-03",
    endDate: "2030-01-26",
    createdBy: "info1@eclinic.eu",
  },
];
const clinicNoStartDate = {
  clinicId: "clinic-id-03",
  name: "Town's Clinic",
  city: "Town One",
  country: CountryCode.KOR,
  startDate: "",
  endDate: null,
  createdBy: "info@eclinic.eu",
};

describe("Tests for Clinic Model", () => {
  const ddbMock = mockClient(awsClients.dynamoDBDocClient);

  beforeEach(() => {
    ddbMock.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("Create New Clinic Successfully No StartDate", async () => {
    // Arrange
    ddbMock.on(PutCommand);
    vi.useFakeTimers();
    const expectedDateTime = "2025-03-04";
    vi.setSystemTime(expectedDateTime);

    // Act
    const clinic = await Clinic.createNewClinic(clinicNoStartDate);

    // Assert
    expect(clinic).toMatchObject({
      ...clinicNoStartDate,
      startDate: new Date(expectedDateTime),
      endDate: null,
    });

    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    expect(ddbMock.commandCalls(PutCommand)[0].firstArg.input).toMatchObject({
      TableName: "test-clinic-details",
      Item: {
        ...clinicNoStartDate,
        startDate: "2025-03-04T00:00:00.000Z",
        pk: "CLINIC#clinic-id-03",
        sk: "CLINIC#ROOT",
      },
    });
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    expect(ddbMock.commandCalls(PutCommand)[0].firstArg.input).toMatchObject({
      ConditionExpression: "attribute_not_exists(pk) AND attribute_not_exists(sk)",
    });
  });

  test("Create New Clinic error handling", async () => {
    // Arrange
    const consoleMock = vi.spyOn(logger, "error").mockImplementation(() => null);
    ddbMock.on(PutCommand).rejectsOnce(Error("--error--"));

    // Act
    await expect(Clinic.createNewClinic(clinicNoStartDate)).rejects.toThrow(Error("--error--"));

    // // Assert
    expect(consoleMock).toHaveBeenCalledOnce();
    expect(consoleMock).toHaveBeenLastCalledWith(
      Error("--error--"),
      "Error saving new clinic details",
    );
  });

  test("Create New Clinic Successfully with StartDate", async () => {
    // Arrange
    ddbMock.on(PutCommand);

    // Act
    const clinic = await Clinic.createNewClinic(clinicsDetails[0]);

    // Assert
    expect(clinic).toMatchObject({
      ...clinicsDetails[0],
      startDate: new Date(clinicsDetails[0].startDate),
      endDate: null,
    });
  });

  test("Get all clinics", async () => {
    const loggerMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    ddbMock.on(ScanCommand).resolves({
      Items: [
        {
          ...clinicsDetails[0],
          pk: "CLINIC#clinic-id-01",
          sk: "CLINIC#ROOT",
        },
        {
          ...clinicsDetails[1],
          pk: "CLINIC#clinic-id-02",
          sk: "CLINIC#ROOT",
        },
      ],
    });

    const results = await Clinic.getAllClinics("");
    expect(results).toHaveLength(2);
    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith(
      { resultCount: 2 },
      "Clinics data fetched successfully",
    );
  });

  test("Get all clinics in a country if specified", async () => {
    const loggerMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    ddbMock.on(ScanCommand).resolves({
      Items: [
        {
          ...clinicsDetails[1],
          pk: "CLINIC#clinic-id-02",
          sk: "CLINIC#ROOT",
        },
        {
          ...clinicsDetails[2],
          pk: "CLINIC#clinic-id-03",
          sk: "CLINIC#ROOT",
        },
      ],
    });

    const results = await Clinic.getAllClinics("KOR");
    expect(results).toHaveLength(2);
    expect(results[0].country).toBe("KOR");
    expect(results[1].country).toBe("KOR");
    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith(
      { resultCount: 2 },
      "Clinics data fetched successfully",
    );
  });

  test("Gettting all clinics error", async () => {
    const loggerMock = vi.spyOn(logger, "error").mockImplementation(() => null);
    ddbMock.on(ScanCommand).rejects("DB Error");

    await expect(Clinic.getAllClinics("")).rejects.toThrowError("DB Error");

    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith(Error("DB Error"), "Error retrieving clinics");
  });

  test("Get all clinics empty db response", async () => {
    const loggerMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    ddbMock.on(ScanCommand).resolves({});

    const results = await Clinic.getAllClinics("");
    expect(results).toHaveLength(0);
    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith("No clinics found");
  });

  describe("clinic activity", () => {
    const now = "2026-11-26T12:00:00.000Z";

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(now));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    test.each([
      ["null endDate", null, true],
      ["missing endDate", undefined, true],
      ["empty-string endDate", "", false],
      ["malformed endDate", "not-a-date", false],
      ["invalid calendar day", "2030-02-30", false],
      ["invalid time", "2030-02-28T24:00:00Z", false],
      ["numeric endDate", 20300125, false],
      ["future endDate", "2030-01-25T00:00:00.000Z", true],
      ["expired endDate", "2020-01-01T00:00:00.000Z", false],
      ["future legacy CSV endDate", "01/12/2030", true],
      ["expired legacy CSV endDate", "31/12/2020", false],
      ["invalid legacy CSV calendar day", "31/02/2030", false],
      ["future local time but expired in UTC", "2026-11-26T13:00:00+02:00", false],
      ["1ms in the future", "2026-11-26T12:00:00.001Z", true],
      ["exactly now", now, false],
      ["1ms in the past", "2026-11-26T11:59:59.999Z", false],
      ["date-only today", "2026-11-26", false],
      ["date-only tomorrow", "2026-11-27", true],
    ])("computeIsActive: %s", (_label, endDate, expected) => {
      expect(Clinic.computeIsActive(endDate)).toBe(expected);
    });

    test.each([
      ["explicit null", null, null, true],
      ["ISO date", "2030-01-25", "2030-01-25T00:00:00.000Z", true],
      ["legacy CSV date", "31/12/2030", "2030-12-31T00:00:00.000Z", true],
      ["ambiguous legacy CSV date", "01/12/2030", "2030-12-01T00:00:00.000Z", true],
      ["invalid ISO calendar day", "2030-02-30", null, false],
      ["invalid legacy calendar day", "31/02/2030", null, false],
      ["empty string", "", null, false],
      ["expired date", "2020-01-01", "2020-01-01T00:00:00.000Z", false],
      [
        "offset crosses into the next UTC date",
        "2026-11-26T23:00:00-02:00",
        "2026-11-27T01:00:00.000Z",
        true,
      ],
      ["offset equals the UTC expiry boundary", "2026-11-26T14:00:00+02:00", now, false],
      [
        "offset is 1 ms before the UTC boundary",
        "2026-11-26T13:59:59.999+02:00",
        "2026-11-26T11:59:59.999Z",
        false,
      ],
      [
        "offset is 1 ms after the UTC boundary",
        "2026-11-26T14:00:00.001+02:00",
        "2026-11-26T12:00:00.001Z",
        true,
      ],
    ])(
      "returns the end date used for activity: %s",
      async (_label, rawEndDate, endDate, isActive) => {
        const item = { ...clinicsDetails[0], endDate: rawEndDate };
        ddbMock.on(ScanCommand).resolves({ Items: [item] });
        ddbMock.on(QueryCommand).resolves({ Items: [item] });

        const [clinic] = await Clinic.getAllClinics(undefined);
        expect(clinic.isActive).toBe(isActive);
        expect(clinic.endDate?.toISOString() ?? null).toBe(endDate);
        await expect(Clinic.isActiveClinic(item.clinicId)).resolves.toBe(isActive);
      },
    );

    test("a clinic onboarded from CSV without an End Date is active in both lookups", async () => {
      // The Glue CSV importer omits endDate entirely for a blank End Date cell.
      const csvClinic = {
        clinicId: "GBR/IOM/Test/AF/01/00X",
        pk: "CLINIC#GBR/IOM/Test/AF/01/00X",
        sk: "CLINIC#ROOT",
        name: "Test Clinic",
        city: "London",
        country: CountryCode.GBR,
        startDate: "2025-01-01",
        createdBy: "BulkDataLoad",
      };
      ddbMock.on(ScanCommand).resolves({ Items: [csvClinic] });
      ddbMock.on(QueryCommand).resolves({ Items: [csvClinic] });

      const [clinic] = await Clinic.getAllClinics(undefined);
      expect(clinic).toMatchObject({ clinicId: csvClinic.clinicId, endDate: null, isActive: true });
      await expect(Clinic.isActiveClinic(csvClinic.clinicId)).resolves.toBe(true);
      expect(ddbMock.commandCalls(QueryCommand)[0].args[0].input).toEqual({
        TableName: Clinic.getTableName(),
        KeyConditionExpression: "pk = :pk AND sk = :sk",
        ExpressionAttributeValues: { ":pk": csvClinic.pk, ":sk": csvClinic.sk },
      });
    });

    test.each(["2020-01-01", "not-a-date"])(
      "single-clinic lookup rejects endDate %s",
      async (endDate) => {
        ddbMock.on(QueryCommand).resolves({ Items: [{ ...clinicsDetails[0], endDate }] });
        await expect(Clinic.isActiveClinic(clinicsDetails[0].clinicId)).resolves.toBe(false);
      },
    );

    test("single-clinic lookup does not treat an unknown clinic as open-ended", async () => {
      ddbMock.on(QueryCommand).resolves({ Items: [] });
      await expect(Clinic.isActiveClinic("unknown-clinic")).resolves.toBe(false);
    });

    test("returns every clinic with a boolean isActive and keeps existing fields", async () => {
      const item = (id: string, startDate: string, endDate: string | null) => ({
        ...clinicsDetails[0],
        clinicId: id,
        startDate,
        endDate,
        pk: `CLINIC#${id}`,
        sk: "CLINIC#ROOT",
      });
      ddbMock.on(ScanCommand).resolves({
        Items: [
          item("no-end", "2025-01-01T00:00:00.000Z", null),
          item("expired", "2020-01-01T00:00:00.000Z", "2021-01-01T00:00:00.000Z"),
          item("future-start", "2030-01-01T00:00:00.000Z", null),
        ],
      });

      const results = await Clinic.getAllClinics(undefined);

      expect(results.map((c) => [c.clinicId, c.isActive])).toEqual([
        ["no-end", true],
        ["expired", false],
        // startDate is not part of the existing active rule (see isActiveClinic)
        ["future-start", true],
      ]);
      expect(Object.keys(results[0].toJson())).toEqual([
        "clinicId",
        "name",
        "city",
        "country",
        "startDate",
        "endDate",
        "createdBy",
      ]);
    });

    test("reads every DynamoDB scan page", async () => {
      const page = (id: string) => ({
        ...clinicsDetails[0],
        clinicId: id,
        pk: `CLINIC#${id}`,
        sk: "CLINIC#ROOT",
      });
      const lastKey = { pk: "CLINIC#page-1-clinic", sk: "CLINIC#ROOT" };
      ddbMock
        .on(ScanCommand)
        .resolvesOnce({ Items: [page("page-1-clinic")], LastEvaluatedKey: lastKey })
        .resolvesOnce({ Items: [page("page-2-clinic")] });

      const results = await Clinic.getAllClinics("KOR");

      expect(results.map((c) => c.clinicId)).toEqual(["page-1-clinic", "page-2-clinic"]);
      const calls = ddbMock.commandCalls(ScanCommand);
      expect(calls).toHaveLength(2);
      expect(calls[0].args[0].input.ExclusiveStartKey).toBeUndefined();
      expect(calls[1].args[0].input.ExclusiveStartKey).toEqual(lastKey);
      expect(calls[0].args[0].input.FilterExpression).toBe("#cv = :countryVal");
    });
  });

  test("Getting clinic by clinicID", async () => {
    ddbMock.on(GetCommand).resolves({
      Item: {
        ...clinicsDetails[0],
        pk: "CLINICN#test-id-01",
        sk: "CLINIC#ROOT",
      },
    });

    // Act
    const clinic = await Clinic.getClinicById("clinic-id-01");

    // Assert
    expect(clinic).toMatchObject({
      ...clinicsDetails[0],
      endDate: null,
    });
  });

  test("Getting clinic by clinicID error handling", async () => {
    const consoleMock = vi.spyOn(logger, "error").mockImplementation(() => null);
    const clinicId = "clinic-id-01";
    ddbMock.on(GetCommand).rejects();

    // Assert
    await expect(Clinic.getClinicById("clinic-id-01")).rejects.toThrow();
    expect(consoleMock).toHaveBeenCalled();
    expect(consoleMock).toHaveBeenLastCalledWith(
      Error(),
      `Error retrieving  clinic with 'clinicId': ${clinicId}`,
    );
  });

  test("Getting clinic by clinicID no results", async () => {
    const consoleMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    ddbMock.on(GetCommand).resolves({
      Item: {},
    });
    // Act
    const clinic = await Clinic.getClinicById("clinic-id-01");

    // Assert
    expect(consoleMock).toHaveBeenCalled();
    expect(consoleMock).toHaveBeenLastCalledWith("No clinic details found");
    expect(clinic).toBeUndefined();
  });

  test("Check active clinic with endDate null", async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          ...clinicsDetails[0],
          startDate: new Date(clinicsDetails[0].startDate),
          endDate: null,
          pk: "CLINICN#test-id-01",
          sk: "CLINIC#DROOT",
        },
      ],
    });

    // Act
    const active = await Clinic.isActiveClinic("clinic-id-01");

    // Assert
    expect(active).toBeTruthy();
  });

  test("Check active clinic multiple results", async () => {
    const consoleMock = vi.spyOn(logger, "error").mockImplementation(() => null);
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          ...clinicsDetails[0],
          startDate: new Date(clinicsDetails[0].startDate),
          endDate: null,
          pk: "CLINICN#test-id-01",
          sk: "CLINIC#DROOT",
        },
        {
          ...clinicsDetails[0],
          startDate: new Date(clinicsDetails[0].startDate),
          endDate: null,
          pk: "CLINICN#test-id-01",
          sk: "CLINIC#DROOT",
        },
      ],
    });

    // Act
    const active = await Clinic.isActiveClinic("clinic-id-01");

    // Assert
    expect(active).toBeFalsy();
    expect(consoleMock).toHaveBeenCalledOnce();
    expect(consoleMock).toHaveBeenLastCalledWith(
      `Retrieved more than 1 clinic with the same 'clinicId': ${clinicsDetails[0].clinicId}`,
    );
  });

  test("Check active clinic error handling", async () => {
    const consoleMock = vi.spyOn(logger, "error").mockImplementation(() => null);
    const clinicId = "clinic-id-01";
    ddbMock.on(QueryCommand).rejects();

    // Assert
    await expect(Clinic.isActiveClinic(clinicId)).rejects.toThrow();
    expect(consoleMock).toHaveBeenCalled();
    expect(consoleMock).toHaveBeenLastCalledWith(
      Error(),
      `Error retrieving the active clinic with 'clinicId': ${clinicId}`,
    );
  });

  test("Check active clinic with endDate in future", async () => {
    ddbMock.on(QueryCommand).resolves({
      Items: [
        {
          ...clinicsDetails[1],
          startDate: new Date(clinicsDetails[1].startDate),
          endDate: clinicsDetails[1].endDate,
          pk: "CLINICN#test-id-01",
          sk: "CLINIC#DROOT",
        },
      ],
    });

    // Act
    const active = await Clinic.isActiveClinic("clinic-id-02");

    // Assert
    expect(active).toBeTruthy();
  });

  test("Convert to json", async () => {
    const consoleMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    const data = {
      ...clinicNoStartDate,
      startDate: new Date(),
    } as NewClinic;

    // Act
    const clinic = await Clinic.createNewClinic(data);
    const result = clinic.toJson();

    // Assert
    expect(consoleMock).toHaveBeenCalled();
    expect(consoleMock).toHaveBeenLastCalledWith(`Clinic details saved successfully`);
    expect(result).toBeInstanceOf(Object);
    expect(result?.clinicId).toBeTruthy();
    expect(result?.name.length).toBeGreaterThan(3);
    expect(result?.city).toBeTruthy();
    expect(result?.country).toBeTypeOf("string");
    expect(result?.startDate).toBeTruthy();
    expect(result).toHaveProperty("endDate");
    expect(result?.createdBy).toBeTruthy();
  });
});
