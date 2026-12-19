import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/db.js';
import { signUpSchema, signInSchema } from '../schemas.js';
import { responseManager } from '../../util.js';
import { config } from '../../config.js';


export async function signup(req: Request, res: Response) {
  console.log('user signup-', req.body);

  try {
    const parsedResponse = await signUpSchema.safeParseAsync(req.body);
    
    if (!parsedResponse.success) {
      return res
        .status(400)
        .json({ message: 'validation error', error: parsedResponse.error });
    }

    const { username, password, name } = parsedResponse.data;

    const userFound = await prisma.user.findUnique({
      where: { username },
      select: { userId: true },
    });
    if (userFound != null) {
      return res
        .status(401)
        .send({ message: 'username taken', error: 'duplicate' });
    }

    const hashed = await Bun.password.hash(password);
    const newUser = await prisma.user.create({
      data: { username, name, password: hashed },
      select: { userId: true },
    });
    if (!newUser.userId) {
      throw new Error('userId not created');
    }

    const userId = newUser.userId;
    await responseManager.putRequest({ type: 'CREATE_USER', payload: { userId } });
    return res
      .status(201)
      .send({ message: 'user created', userId: newUser.userId });
  } catch (error) {
    console.log('error on the signup-', error);
    return res.status(404).send({ error: 'error occured', message: error });
  }
}

export async function signin(req: Request, res: Response) {
  try {
    const parsedData = signInSchema.safeParse(req.body);

    if (!parsedData.success) {
      return res.status(400).json({
        message: 'validation error',
        error: parsedData.error,
      });
    }

    const { username, password } = parsedData.data;

    const user = await prisma.user.findUnique({
      where: { username },
      select: { password: true, userId: true, username: true, name: true },
    });

    if (!user) {
      return res
        .status(404)
        .send({ message: 'please check your password and username' });
    }

    const match = await Bun.password.verify(password, user.password);
    if (!match) {
      return res
        .status(400)
        .send({ message: 'please check your password and username' });
    }

    const passCode = config.JWT_PASS;
    if (passCode === undefined) {
      console.log(' env are not loaded');
      return res.status(500).send({ message: 'internal server error' });
    }
    const token = jwt.sign({ userId: user.userId, username, name: user.name }, passCode, {
      expiresIn: '1d',
    });

   if (config.ENVIRONMENT === "local" || config.ENVIRONMENT === "development")
    return res
  .status(200)
  .cookie("Authorization", token, {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
  })
  .json({
    message: "successfull",
    username,
    name: user.name,
    userId: user.userId,
    token,
  });
    
  return res
  .status(200)
  .cookie("Authorization", token, {
    domain: ".manivathala.com",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
  })
  .json({
    message: "successfull",
    username,
    name: user.name,
    userId: user.userId,
    token,
  });
    
  } catch (error) {
    console.log('error on the signin-', error);
    return res.status(404).send({ error: 'error occured', message: error });
  }
}
