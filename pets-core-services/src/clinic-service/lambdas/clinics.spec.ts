import { GetCommand, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { APIGatewayProxyResult } from "aws-lambda";
import { mockClient } from "aws-sdk-client-mock";
import { describe, expect, test, vi } from "vitest";

import awsClients from "../../shared/clients/aws";
import { CountryCode } from "../../shared/country";
import { logger } from "../../shared/logger";
import { PetsAPIGatewayProxyEvent } from "../../shared/types";
import { context, mockAPIGwEvent } from "../../test/mocks/events";
import { NewClinic } from "../models/clinics";
import { handler } from "./clinics";

const clinicDetails: NewClinic[] = [
  {
    clinicId: "Test-Clinic-Id",
    name: "Test Clinic",
    city: "Test Town",
    country: CountryCode.ALA,
    startDate: "2025-03-03",
    endDate: null,
    createdBy: "hardcoded@user.com",
  },
];

// A blank End Date in the onboarding CSV leaves endDate absent in DynamoDB.
const csvClinic = {
  clinicId: clinicDetails[0].clinicId,
  name: clinicDetails[0].name,
  city: clinicDetails[0].city,
  country: clinicDetails[0].country,
  startDate: clinicDetails[0].startDate,
  createdBy: "BulkDataLoad",
  pk: `CLINIC#${clinicDetails[0].clinicId}`,
  sk: "CLINIC#ROOT",
};

describe("Test for Clinic Lambda", () => {
  const ddbMock = mockClient(awsClients.dynamoDBDocClient);

  test("Creating a Clinic", async () => {
    // Arrange
    const event: PetsAPIGatewayProxyEvent = {
      ...mockAPIGwEvent,
      resource: "/clinics/{clinicId}",
      path: `/clinics/${clinicDetails[0].clinicId}`,
      pathParameters: {
        clinicId: clinicDetails[0].clinicId,
      },
      httpMethod: "POST",
      body: JSON.stringify({
        ...clinicDetails[0],
      }),
    };

    // Act
    const response: APIGatewayProxyResult = await handler(event, context);
    const parsedBody = JSON.parse(response.body) as { body: string };

    // Assert
    expect(response.statusCode).toBe(200);

    expect(parsedBody).toMatchObject({
      ...clinicDetails[0],
      startDate: new Date(clinicDetails[0].startDate).toISOString(),
    });
  });

  test("Fetching a Clinic", async () => {
    // Arrange;
    const event: PetsAPIGatewayProxyEvent = {
      ...mockAPIGwEvent,
      resource: "/clinics/{clinicId}",
      path: "/clinics/12345",
      pathParameters: {
        clinicId: "12345",
      },
      httpMethod: "GET",
    };

    ddbMock.on(GetCommand).resolves({
      Item: {
        ...clinicDetails[0],
        pk: "CLINIC#t12345",
        sk: "CLINIC#ROOT",
      },
    });
    // Act
    const response: APIGatewayProxyResult = await handler(event, context);

    // Assert
    expect(response.statusCode).toBe(200);
  });

  test("Fetching all clinics includes a CSV-onboarded clinic with a blank End Date as active", async () => {
    // Arrange;
    const loggerMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    const event: PetsAPIGatewayProxyEvent = {
      ...mockAPIGwEvent,
      resource: "/clinics",
      path: "/clinics",
      httpMethod: "GET",
    };

    ddbMock.on(ScanCommand).resolves({
      Items: [csvClinic, { ...csvClinic, clinicId: "legacy-clinic", endDate: "01/12/2030" }],
    });

    // Act
    const response: APIGatewayProxyResult = await handler(event, context);

    // Assert
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject([
      {
        ...clinicDetails[0],
        startDate: new Date(clinicDetails[0].startDate).toISOString(),
        createdBy: csvClinic.createdBy,
        isActive: true,
      },
      { clinicId: "legacy-clinic", endDate: "2030-12-01T00:00:00.000Z", isActive: true },
    ]);
    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith(
      { resultCount: 2 },
      "Clinics data fetched successfully",
    );
  });

  test("Checking a CSV-onboarded clinic with a blank End Date returns active", async () => {
    // Arrange;
    const loggerMock = vi.spyOn(logger, "info").mockImplementation(() => null);
    const event: PetsAPIGatewayProxyEvent = {
      ...mockAPIGwEvent,
      resource: "/clinics/isactive",
      path: "/clinics/isactive",
      httpMethod: "GET",
      queryStringParameters: { clinicId: `${clinicDetails[0].clinicId}` },
    };
    ddbMock.on(QueryCommand).resolves({ Items: [csvClinic] });

    // Act
    const response: APIGatewayProxyResult = await handler(event, context);

    // Assert
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ isActive: true });
    expect(loggerMock).toHaveBeenCalled();
    expect(loggerMock).toHaveBeenLastCalledWith(
      `The clinic with 'clinicId': ${clinicDetails[0].clinicId} is active`,
    );
  });
});
